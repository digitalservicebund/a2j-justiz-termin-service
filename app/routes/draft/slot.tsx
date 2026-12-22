import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { addDraftSlot, updateDraftSlot } from "~/adapters/appointments/appointments.server";
import { getCourt } from "~/adapters/users/richter.server";
import { getHearingHours, listSitzungstage } from "~/adapters/users/sitzungstage.server";
import { AppShell } from "~/components/shared/AppShell";
import { combineMessages } from "~/components/shared/combine-messages";
import { DateField, TimeField } from "~/components/shared/DateTimeField";
import { ErrorMessage } from "~/components/shared/ErrorMessage";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { classNames } from "~/components/shared/kern/layout";
import { holidayAt, isNationwideHoliday } from "~/core/domain/court/holidays.server";
import type { HearingHours } from "~/core/domain/sitzungstag";
import { getDb } from "~/database/database";
import { requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import { draftSlotsPath, NEW_ITEM, OVERVIEW_PATH } from "~/lib/web/paths";
import { usePilotFeature } from "~/lib/web/pilot-features";
import { notFound } from "~/lib/web/responses";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import { beforeDeadline, draftDeadlineDay } from "./response-deadline.server";
import {
  emptySlot,
  SLOT_ERROR_GROUPS,
  parseSlotForm,
  readSlot,
  slotFieldNames,
  validateSlot,
  type SlotErrors,
  type SlotInput,
} from "./schema";
import { slotFingerprint, slotWarnings, type SlotHoliday } from "./slot-warnings";
import { rangeToSlot, slotToRange } from "./slots";

import "./draft.css";
import "./slot.css";

type Params = { params: { appointmentId?: string; slotId?: string } };

// Only a draft can be changed. The slot is a draft exactly when its appointment is.
const loadDraft = (request: Request, { params }: Params) =>
  requireOwnAppointment(request, params, { status: "draft", otherwise: OVERVIEW_PATH });

const pad = (value: number) => String(value).padStart(2, "0");

// A new slot has no date yet. Its times start as the judge's general Verhandlungszeiten, if any.
const newSlot = (hours: HearingHours | null): SlotInput =>
  hours
    ? {
        ...emptySlot,
        startHour: pad(hours.start.hour),
        startMinute: pad(hours.start.minute),
        endHour: pad(hours.end.hour),
        endMinute: pad(hours.end.minute),
      }
    : emptySlot;

export async function loader({ request, params }: { request: Request } & Params) {
  const { user, appointment } = await loadDraft(request, { params });
  const isNew = params.slotId === NEW_ITEM;
  // A copy starts from the values of the slot it copies; an edit from the slot itself.
  const sourceId = isNew ? new URL(request.url).searchParams.get("kopie") : params.slotId;
  const source = appointment.slots.find((slot) => slot.id === sourceId);
  if (!isNew && !source) throw notFound();

  return {
    user,
    isNew,
    cancelHref: draftSlotsPath(appointment.id),
    values: source ? rangeToSlot(source) : newSlot(await getHearingHours(getDb(), user.id)),
  };
}

// The form field that says which slot the judge saw the warnings for and still wants to save.
export const ACKNOWLEDGEMENT_FIELD = "bestaetigt";

// Errors stop the slot. Warnings come with the acknowledgement that saves it anyway.
type ActionResult = {
  values: SlotInput;
  errors: SlotErrors;
  warnings?: string[];
  acknowledgement?: string;
};

const respond = (result: ActionResult, status: number) => data(result, { status });

// The public holiday on the day at the court, if any. A draft takes the court of its judge, so that
// court counts.
async function holidayOn(
  userId: string,
  day: Temporal.PlainDate,
): Promise<SlotHoliday | undefined> {
  const courtCode = await getCourt(getDb(), userId);
  const holiday = holidayAt(courtCode, day);
  return holiday && { ...holiday, nationwide: isNationwideHoliday(day) };
}

export async function action({ request, params }: { request: Request } & Params) {
  const { user, appointment } = await loadDraft(request, { params });
  const db = getDb();
  const isNew = params.slotId === NEW_ITEM;
  const form = await request.formData();
  const values = parseSlotForm(form);
  const reject = (errors: SlotErrors) => respond({ values, errors }, 400);

  if (!isNew && !appointment.slots.some((slot) => slot.id === params.slotId)) throw notFound();

  const others = appointment.slots.filter((slot) => slot.id !== params.slotId).map(rangeToSlot);
  const result = validateSlot(values, others);
  if (!result.success) return reject(result.errors);

  // Warnings do not stop the slot, but the judge sees them once before it is saved. The second
  // "Speichern" carries the acknowledgement of exactly these values; any change warns again.
  const slot = readSlot(values);
  if (slot) {
    const fingerprint = slotFingerprint(slot);
    if (form.get(ACKNOWLEDGEMENT_FIELD) !== fingerprint) {
      const deadline = await draftDeadlineDay(
        user.id,
        await getCourt(db, user.id),
        appointment.responseDeadline,
      );
      const warnings = slotWarnings(slot.day, {
        holiday: await holidayOn(user.id, slot.day),
        sitzungstage: await listSitzungstage(db, user.id),
        beforeDeadline: beforeDeadline(slotToRange(values).start, deadline),
      });
      if (warnings.length > 0) {
        return respond({ values, errors: {}, warnings, acknowledgement: fingerprint }, 200);
      }
    }
  }

  const range = slotToRange(values);
  const saved = isNew
    ? await addDraftSlot(db, user.id, appointment.id, range)
    : await updateDraftSlot(db, user.id, appointment.id, params.slotId ?? "", range);
  if (!saved) throw notFound();
  return redirect(draftSlotsPath(appointment.id));
}

// The one message that names every problem of the slot.
const ERROR_ID = "slot-error";

export default function CreateTerminSlot() {
  const { user, isNew, cancelHref, values: saved } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  // The first part of the date field, which the warnings point to.
  const dateFieldId = usePilotFeature("native-date-time")
    ? slotFieldNames.date.name
    : slotFieldNames.date.day;

  // What the user just submitted wins over the saved slot.
  const values = result?.values ?? saved;
  const errors = result?.errors ?? {};
  const message = combineMessages(SLOT_ERROR_GROUPS.map((group) => errors[group]));

  // Whether a field is marked invalid; the one message then describes it.
  const errorState = (group: "date" | "start" | "end") => {
    const invalid = Boolean(errors[group] || errors.overlap || (group === "end" && errors.range));
    return { invalid, describedBy: invalid ? ERROR_ID : undefined };
  };

  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          {result?.acknowledgement && (
            <input type="hidden" name={ACKNOWLEDGEMENT_FIELD} value={result.acknowledgement} />
          )}
          <KernStack gap="sm">
            <KernBody size="small" bold>
              Zeitfenster
            </KernBody>
            {result?.warnings && (
              <KernAlert type="warning" title="Bitte überprüfen Sie das Zeitfenster.">
                <ul className="create-termin-slot__warnings">
                  {result.warnings.map((warning) => (
                    <li key={warning}>
                      <a href={`#${dateFieldId}`} className="kern-link">
                        {warning}
                      </a>
                    </li>
                  ))}
                </ul>
              </KernAlert>
            )}
            <KernHeading size="large" level={1}>
              {isNew
                ? "Geben Sie Ihr verfügbares Zeitfenster an"
                : "Ändern Sie Ihr verfügbares Zeitfenster"}
            </KernHeading>
          </KernStack>

          {/* The fields and the message under them, with KERN's error border, as in the design. */}
          <div
            className={classNames("create-termin__error-group", message && "kern-fieldset--error")}
          >
            <KernCluster gap="md" align="end" className="create-termin-slot__fields">
              <DateField
                label="Datum"
                names={slotFieldNames.date}
                value={values}
                {...errorState("date")}
              />
              <span className="kern-body create-termin-slot__word">von</span>
              <TimeField
                label="Beginn"
                names={slotFieldNames.start}
                value={{ hour: values.startHour, minute: values.startMinute }}
                {...errorState("start")}
              />
              <span className="kern-body create-termin-slot__word">bis</span>
              <TimeField
                label="Ende"
                names={slotFieldNames.end}
                value={{ hour: values.endHour, minute: values.endMinute }}
                {...errorState("end")}
              />
            </KernCluster>
            {message && <ErrorMessage id={ERROR_ID}>{message}</ErrorMessage>}
          </div>

          <FormActions>
            <KernLinkButton style="secondary" to={cancelHref}>
              <KernLabel>Abbrechen</KernLabel>
            </KernLinkButton>
            {/* After the warnings, saving the same slot again takes it as it is. */}
            <KernButton type="submit" disabled={pending}>
              {result?.acknowledgement ? "Trotzdem speichern" : "Speichern"}
            </KernButton>
          </FormActions>
        </FormStack>
      </FlowPage>
    </AppShell>
  );
}
