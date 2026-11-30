import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { addDraftSlot, updateDraftSlot } from "~/adapters/appointments/appointments.server";
import { AppShell } from "~/components/shared/AppShell";
import { DateField, TimeField } from "~/components/shared/DateTimeField";
import { ErrorMessage } from "~/components/shared/ErrorMessage";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { getDb } from "~/database/database";
import { requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import { NEW_ITEM, OVERVIEW_PATH } from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import {
  emptySlot,
  MAX_SLOTS,
  formatMinutes,
  messages,
  parseSlotForm,
  slotFieldNames,
  validateSlot,
  type SlotErrorGroup,
  type SlotErrors,
  type SlotInput,
} from "./schema";
import { rangeToSlot, slotToRange } from "./slots";
import { slotsHomePath } from "./wizard.server";

import "./draft.css";
import "./slot.css";

type Params = { params: { appointmentId?: string; slotId?: string } };

// Only a draft can be changed. The slot is a draft exactly when its appointment is.
const loadDraft = (request: Request, { params }: Params) =>
  requireOwnAppointment(request, params, { status: "draft", otherwise: OVERVIEW_PATH });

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
    cancelHref: await slotsHomePath(user.id, appointment.id),
    minDurationMinutes: appointment.minDurationMinutes ?? null,
    values: source ? rangeToSlot(source) : emptySlot,
  };
}

type ActionResult = { values: SlotInput; errors: SlotErrors };

export async function action({ request, params }: { request: Request } & Params) {
  const { user, appointment } = await loadDraft(request, { params });
  const db = getDb();
  const isNew = params.slotId === NEW_ITEM;
  const values = parseSlotForm(await request.formData());
  const reject = (errors: SlotErrors) =>
    data({ values, errors } satisfies ActionResult, { status: 400 });

  if (!isNew && !appointment.slots.some((slot) => slot.id === params.slotId)) throw notFound();
  if (isNew && appointment.slots.length >= MAX_SLOTS) {
    return reject({ overlap: messages.tooManySlots });
  }

  const others = appointment.slots.filter((slot) => slot.id !== params.slotId).map(rangeToSlot);
  const result = validateSlot(values, others, new Date(), appointment.minDurationMinutes ?? null);
  if (!result.success) return reject(result.errors);

  const range = slotToRange(values);
  const saved = isNew
    ? await addDraftSlot(db, user.id, appointment.id, range)
    : await updateDraftSlot(db, user.id, appointment.id, params.slotId ?? "", range);
  if (!saved) throw notFound();
  return redirect(await slotsHomePath(user.id, appointment.id));
}

const errorId = (group: SlotErrorGroup) => `slot-${group}-error`;

export default function CreateTerminSlot() {
  const {
    user,
    isNew,
    cancelHref,
    minDurationMinutes,
    values: saved,
  } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";

  // What the user just submitted wins over the saved slot.
  const values = result?.values ?? saved;
  const errors = result?.errors ?? {};
  const groups = (["date", "start", "end", "range", "overlap"] as const).filter(
    (group) => errors[group],
  );

  // Whether a field is marked invalid, and which messages describe it.
  const errorState = (group: "date" | "start" | "end") => ({
    invalid: Boolean(errors[group] || errors.overlap || (group === "end" && errors.range)),
    describedBy:
      [group, ...(group === "end" ? ["range" as const] : []), "overlap" as const]
        .filter((name) => errors[name])
        .map(errorId)
        .join(" ") || undefined,
  });

  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          <KernStack gap="sm">
            <KernBody size="small" bold>
              Zeitfenster
            </KernBody>
            <KernHeading size="large" level={1}>
              {isNew
                ? "Geben Sie Ihr verfügbares Zeitfenster an"
                : "Ändern Sie Ihr verfügbares Zeitfenster"}
            </KernHeading>
            {minDurationMinutes !== null && (
              <KernBody>Mindestdauer der Verhandlung: {formatMinutes(minDurationMinutes)}</KernBody>
            )}
          </KernStack>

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

          {groups.length > 0 && (
            <KernStack gap="sm">
              {groups.map((group) => (
                <ErrorMessage id={errorId(group)} key={group}>
                  {errors[group]}
                </ErrorMessage>
              ))}
            </KernStack>
          )}

          <FormActions>
            <KernLinkButton style="secondary" to={cancelHref}>
              <KernLabel>Abbrechen</KernLabel>
            </KernLinkButton>
            <KernButton type="submit" disabled={pending}>
              Speichern
            </KernButton>
          </FormActions>
        </FormStack>
      </FlowPage>
    </AppShell>
  );
}
