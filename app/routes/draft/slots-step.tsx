import { Link, data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { deleteDraftSlot, type Appointment } from "~/adapters/appointments/appointments.server";
import { listSitzungstage } from "~/adapters/users/sitzungstage.server";
import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLink } from "~/components/shared/kern/KernLink";
import { KernStack } from "~/components/shared/kern/KernStack";
import { holidayAt } from "~/core/domain/court/holidays.server";
import { formatRangeLong } from "~/core/domain/time/format";
import { berlinDay } from "~/core/domain/time/time-zone";
import { getDb } from "~/database/database";
import { requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import {
  confirmDraftPath,
  draftPath,
  NEW_ITEM,
  OVERVIEW_PATH,
  SETTINGS_PATH,
  slotPath,
  slotsStepPath,
} from "~/lib/web/paths";
import { badRequest, notFound } from "~/lib/web/responses";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import { HolidayAlert } from "./holiday-note";
import { INTENT, intent, parseIntent } from "./intent";
import { formatMinutes, validateCreateTermin, type CreateTerminErrors } from "./schema";
import { SlotTable } from "./slot-table";
import { describeSlot, rangeToSlot } from "./slots";
import { addOneSuggestion } from "./suggest.server";
import { usesWizard } from "./wizard.server";

import "./draft.css";

type Params = { params: { appointmentId?: string } };

// After a redirect, the URL says what was suggested, so the page can say so.
const BATCH_PARAM = "vorgeschlagen";
const ONE_PARAM = "vorschlag";
const NONE_PARAM = "kein-vorschlag";

// The time slots are the second step, so the details of the first have to be complete.
const detailsComplete = (draft: Appointment) =>
  draft.aktenzeichen.trim() !== "" && Boolean(draft.minDurationMinutes) && Boolean(draft.courtCode);

// The second step of a draft, which only the wizard has. Without it, or with the first step
// unfinished, the judge is sent to the first step.
async function loadStep(request: Request, { params }: Params) {
  const loaded = await requireOwnAppointment(request, params, {
    status: "draft",
    otherwise: OVERVIEW_PATH,
  });
  const { user, appointment } = loaded;
  if (!(await usesWizard(user.id)) || !detailsComplete(appointment)) {
    throw redirect(draftPath(appointment.id));
  }
  return loaded;
}

type Notice = { type: "success" | "warning"; title: string };

function noticeOf(search: URLSearchParams, draft: Appointment): Notice | null {
  const count = Number(search.get(BATCH_PARAM));
  if (Number.isInteger(count) && count > 0) {
    return {
      type: "success",
      title:
        count === 1
          ? "Wir haben Ihnen 1 Zeitfenster vorgeschlagen. Prüfen Sie es."
          : `Wir haben Ihnen ${count} Zeitfenster vorgeschlagen. Prüfen Sie sie.`,
    };
  }
  // Only a slot the draft still has is named.
  const one = draft.slots.find(({ start }) => String(start.getTime()) === search.get(ONE_PARAM));
  if (one) {
    return {
      type: "success",
      title: `Wir haben das Zeitfenster am ${formatRangeLong(one)} vorgeschlagen.`,
    };
  }
  if (search.has(NONE_PARAM)) {
    return {
      type: "warning",
      title:
        "Wir konnten kein weiteres passendes Zeitfenster finden. Fügen Sie eines selbst hinzu.",
    };
  }
  return null;
}

export async function loader({ request, params }: { request: Request } & Params) {
  const { user, appointment } = await loadStep(request, { params });
  const sitzungstage = await listSitzungstage(getDb(), user.id);
  return {
    user,
    id: appointment.id,
    minDurationMinutes: appointment.minDurationMinutes ?? null,
    slots: appointment.slots.map((slot) => ({
      id: slot.id,
      ...describeSlot(slot),
      // The public holiday at the court on the day of the slot, if any. Suggestions avoid certain
      // holidays, but the judge may add a slot on one.
      holiday: holidayAt(appointment.courtCode, berlinDay(slot.start)) ?? null,
    })),
    notice: noticeOf(new URL(request.url).searchParams, appointment),
    // Without Sitzungstage, suggestions fall back to every weekday from 9:00 to 18:00.
    withoutSitzungstage: sitzungstage.length === 0,
  };
}

type ActionResult = { errors: CreateTerminErrors };

export async function action({ request, params }: { request: Request } & Params) {
  const { user, appointment } = await loadStep(request, { params });
  const db = getDb();
  const { id } = appointment;
  const submitted = parseIntent((await request.formData()).get(INTENT));
  if (!submitted) throw badRequest();

  switch (submitted.command) {
    case "back":
      return redirect(draftPath(id));
    case "add-slot":
      return redirect(slotPath(id, NEW_ITEM));
    case "edit-slot":
      return redirect(slotPath(id, submitted.id));
    case "copy-slot":
      return redirect(slotPath(id, NEW_ITEM, submitted.id));
    case "delete-slot":
      if (!(await deleteDraftSlot(db, user.id, id, submitted.id))) throw notFound();
      return redirect(slotsStepPath(id));
    case "suggest-slot": {
      const added = await addOneSuggestion(db, user.id, appointment);
      return redirect(
        slotsStepPath(id, added ? `${ONE_PARAM}=${added.start.getTime()}` : NONE_PARAM),
      );
    }
    case "next": {
      const result = validateCreateTermin({
        aktenzeichen: appointment.aktenzeichen,
        minDurationMinutes: appointment.minDurationMinutes ?? null,
        courtCode: appointment.courtCode ?? null,
        slots: appointment.slots.map(rangeToSlot),
      });
      if (result.success) return redirect(confirmDraftPath(id));
      return data({ errors: result.errors } satisfies ActionResult, { status: 400 });
    }
    // The persons and the court belong to the first step.
    default:
      throw badRequest();
  }
}

export default function CreateTerminSlots() {
  const { user, minDurationMinutes, slots, notice, withoutSitzungstage } =
    useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  const errors = result?.errors;
  const rowErrors = (index: number) => Object.values(errors?.rows[index] ?? {});

  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          {/* Pressing Enter submits the first button, which has to be "Weiter". */}
          <button
            type="submit"
            name={INTENT}
            value={intent({ command: "next" })}
            hidden
            tabIndex={-1}
          />
          <KernStack as="section" gap="md" aria-labelledby="zeitfenster">
            <KernStack gap="sm">
              <KernBody size="small" bold className="kern-m-none">
                Schritt 2 von 2
              </KernBody>
              <KernHeading className="kern-m-none" size="large" level={1} id="zeitfenster">
                Geben Sie die Zeitfenster an
              </KernHeading>
              <KernBody className="kern-m-none">
                Die Verfahrensbeteiligten geben an, wann sie in diesen Zeitfenstern Zeit haben.
                {minDurationMinutes !== null &&
                  ` Mindestdauer der Verhandlung: ${formatMinutes(minDurationMinutes)}.`}
              </KernBody>
            </KernStack>

            {notice && <KernAlert type={notice.type} title={notice.title} />}
            {withoutSitzungstage && (
              <KernAlert type="info" title="Vorschläge ohne Sitzungstage">
                <p className="kern-body">
                  Wir schlagen Zeitfenster montags bis freitags zwischen 9 und 18 Uhr vor.{" "}
                  <KernLink as={Link} to={SETTINGS_PATH}>
                    Legen Sie Ihre Sitzungstage in den Einstellungen fest
                  </KernLink>
                  , um passendere Vorschläge zu erhalten.
                </p>
              </KernAlert>
            )}

            <HolidayAlert holidays={slots.map(({ holiday }) => holiday)} />

            <SlotTable slots={slots} rowErrors={rowErrors} error={errors?.slots} suggest />
          </KernStack>

          <FormActions>
            <KernButton
              type="submit"
              name={INTENT}
              value={intent({ command: "back" })}
              style="secondary"
            >
              <KernLabel>Zurück</KernLabel>
            </KernButton>
            <KernButton
              type="submit"
              name={INTENT}
              value={intent({ command: "next" })}
              disabled={pending}
            >
              Weiter
            </KernButton>
          </FormActions>
        </FormStack>
      </FlowPage>
    </AppShell>
  );
}
