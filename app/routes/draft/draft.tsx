import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import {
  createDraftAppointment,
  deleteDraftIfEmpty,
  deleteDraftSlot,
  getAppointment,
  updateDraftDetails,
} from "~/adapters/appointments/appointments.server";
import {
  deleteDraftParticipant,
  listParticipants,
} from "~/adapters/appointments/participants.server";
import { requireRole } from "~/adapters/session/session";
import { isPilotFeatureEnabled } from "~/adapters/users/pilot-features.server";
import { getCourt, getResponseWorkingDays } from "~/adapters/users/richter.server";
import { AppShell } from "~/components/shared/AppShell";
import { readDateField } from "~/components/shared/date-time-field";
import { DateField } from "~/components/shared/DateTimeField";
import { ErrorMessage } from "~/components/shared/ErrorMessage";
import { FlowPage } from "~/components/shared/FlowPage";
import { FieldColumn, FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernStack } from "~/components/shared/kern/KernStack";
import { KernCell } from "~/components/shared/kern/KernTable";
import { courtName } from "~/core/domain/court/court";
import { holidayAt } from "~/core/domain/court/holidays.server";
import { berlinDay } from "~/core/domain/time/time-zone";
import { getDb } from "~/database/database";
import { getOwnAppointment } from "~/lib/auth/appointment-guard.server";
import { courtMessages } from "~/lib/web/court-form";
import {
  confirmDraftPath,
  draftPath,
  NEW_ITEM,
  newParticipantPath,
  OVERVIEW_PATH,
  participantPath,
  slotPath,
} from "~/lib/web/paths";
import { badRequest, notFound } from "~/lib/web/responses";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import {
  BeforeDeadlineAlert,
  BeforeDeadlineNote,
  DeadlineDayNote,
  type DeadlineDay,
} from "./deadline-note";
import { DraftTable } from "./draft-table";
import { HolidayAlert, HolidayNote } from "./holiday-note";
import { INTENT, intent, parseIntent } from "./intent";
import { MAX_PARTICIPANTS } from "./participant.schema";
import { beforeDeadline, deadlineDayOf, proposeResponseDeadline } from "./response-deadline.server";
import {
  aktenzeichenProblem,
  MAX_SLOTS,
  messages,
  parseMinDuration,
  parseResponseDeadline,
  responseDeadlineFieldNames,
  toDateInput,
  validateCreateTermin,
  type CreateTerminErrors,
  type DateInput,
} from "./schema";
import { describeSlot, rangeToSlot } from "./slots";

import "./draft.css";

// A Terminumfrage belongs to the court of its judge, which only administrators assign. The page
// names it; a judge without one is told to ask the administration and cannot go on.
const courtOf = (code: string | null) => (code ? { code, name: courtName(code) ?? code } : null);

// The Rückmeldedatum the page shows: the one of the draft, else the judge's number of working
// days after today. With the reason it is not a working day, if it is not.
async function responseDeadlineOf(
  userId: string,
  courtCode: string | null | undefined,
  stored: string | null | undefined,
) {
  const day =
    stored ??
    proposeResponseDeadline(courtCode, await getResponseWorkingDays(getDb(), userId), new Date());
  return { day, input: toDateInput(day), note: deadlineDayOf(courtCode, day) };
}

export async function loader({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  const court = courtOf(await getCourt(getDb(), user.id));
  // Only judges who switched on the pilot feature are asked for a minimum duration.
  const minDurationEnabled = await isPilotFeatureEnabled(getDb(), user.id, "min-duration");
  const draftId = new URL(request.url).searchParams.get("entwurf");
  if (!draftId) {
    const { input, note } = await responseDeadlineOf(user.id, court?.code, null);
    return { user, minDurationEnabled, draft: null, court, responseDeadline: input, note };
  }

  // The draft is the only place the entered data lives, so every visit reads it from there.
  const appointment = await getOwnAppointment(user.id, draftId, {
    status: "draft",
    otherwise: OVERVIEW_PATH,
  });
  // A draft takes the court of its judge every time it is saved, so that court counts, also for a
  // draft that still has another one. Without one, the draft's own.
  const courtCode = court?.code ?? appointment.courtCode;
  const deadline = await responseDeadlineOf(user.id, courtCode, appointment.responseDeadline);
  return {
    user,
    minDurationEnabled,
    court,
    responseDeadline: deadline.input,
    note: deadline.note,
    draft: {
      id: appointment.id,
      aktenzeichen: appointment.aktenzeichen,
      minDurationMinutes: appointment.minDurationMinutes ?? null,
      participants: await listParticipants(getDb(), user.id, appointment.id),
      slots: appointment.slots.map((slot) => ({
        id: slot.id,
        ...describeSlot(slot),
        // The public holiday at the court on the day of the slot, if any.
        holiday: holidayAt(courtCode, berlinDay(slot.start)) ?? null,
        // Whether the slot may come before every guest answered.
        beforeDeadline: beforeDeadline(slot.start, deadline.day),
        // Lets the server say which row a problem belongs to.
        input: rangeToSlot(slot),
      })),
    },
  };
}

type ActionResult = {
  aktenzeichen: string;
  // As typed, so a rejected submit can show it again.
  minDuration: string;
  responseDeadline: DateInput;
  errors: {
    aktenzeichen?: string;
    minDuration?: string;
    court?: string;
    responseDeadline?: string;
    slots?: string;
    rows: CreateTerminErrors["rows"];
  };
};

// Every button of the form submits the Aktenzeichen and the minimum duration with it, so nothing
// typed is lost on the way to another page. The intent says what the user asked for; the buttons of a row carry its id.
// Without the pilot feature "min-duration" the form has no minimum duration, so the action ignores
// the field and leaves the one stored with the draft as it is.
export async function action({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  const db = getDb();
  const formData = await request.formData();
  // Checked before anything is saved, so a request no button can send changes nothing.
  const submitted = parseIntent(formData.get(INTENT));
  if (!submitted) throw badRequest();
  const aktenzeichen = String(formData.get("aktenzeichen") ?? "");
  const minDuration = String(formData.get("minDuration") ?? "");
  const responseDeadline = readDateField(formData, responseDeadlineFieldNames);
  const draftIdValue = formData.get("appointmentId");
  const draftId = typeof draftIdValue === "string" ? draftIdValue : "";

  if (submitted.command === "cancel") {
    if (draftId) await deleteDraftIfEmpty(db, user.id, draftId);
    return redirect(OVERVIEW_PATH);
  }

  const final = submitted.command === "next";
  const minDurationEnabled = await isPilotFeatureEnabled(db, user.id, "min-duration");
  const problem = aktenzeichenProblem(aktenzeichen, { required: final });
  const duration = minDurationEnabled
    ? parseMinDuration(minDuration, { required: final })
    : { minutes: undefined, problem: undefined };
  // Saving a draft keeps an empty Rückmeldedatum empty; "Weiter" checks it with the rest.
  const deadline = parseResponseDeadline(responseDeadline);
  // The draft always takes the judge's court, so a court assigned meanwhile is the one it gets.
  const courtCode = await getCourt(db, user.id);
  const rejected = (errors: Partial<ActionResult["errors"]>) =>
    data(
      {
        aktenzeichen,
        minDuration,
        responseDeadline,
        errors: { rows: {}, ...errors },
      } satisfies ActionResult,
      { status: 400 },
    );
  if (problem || duration.problem !== undefined || deadline.problem !== undefined) {
    return rejected({
      aktenzeichen: problem,
      minDuration: duration.problem,
      // A missing Rückmeldedatum is named together with the other problems.
      responseDeadline:
        deadline.problem ??
        (final && deadline.day === null ? messages.responseDeadlineRequired : undefined),
      court: final && courtCode === null ? courtMessages.none : undefined,
    });
  }

  const details = {
    aktenzeichen: aktenzeichen.trim(),
    minDurationMinutes: duration.minutes,
    courtCode,
    responseDeadline: deadline.day,
  };
  let id = draftId;
  if (id) {
    if (!(await updateDraftDetails(db, user.id, id, details))) throw notFound();
  } else if (final) {
    // Nothing was entered, so there is no draft; the checks below report what is missing.
  } else {
    id = await createDraftAppointment(db, user.id, details);
  }

  switch (submitted.command) {
    case "add-slot":
      return redirect(slotPath(id, NEW_ITEM));
    case "edit-slot":
      return redirect(slotPath(id, submitted.id));
    case "copy-slot":
      return redirect(slotPath(id, NEW_ITEM, submitted.id));
    case "delete-slot":
      if (!(await deleteDraftSlot(db, user.id, id, submitted.id))) throw notFound();
      return redirect(draftPath(id));
    case "add-person-safe-id":
      return redirect(newParticipantPath(id, "safe-id"));
    case "add-person-email":
      return redirect(newParticipantPath(id, "e-mail"));
    case "edit-person":
      return redirect(participantPath(id, submitted.id));
    case "delete-person":
      if (!(await deleteDraftParticipant(db, user.id, id, submitted.id))) throw notFound();
      return redirect(draftPath(id));
    case "next": {
      const appointment = id ? await getAppointment(db, user.id, id) : undefined;
      const result = validateCreateTermin(
        {
          aktenzeichen,
          minDurationMinutes:
            duration.minutes === undefined
              ? (appointment?.minDurationMinutes ?? null)
              : duration.minutes,
          courtCode,
          slots: appointment?.slots.map(rangeToSlot) ?? [],
          responseDeadline: deadline.day,
        },
        { minDurationRequired: minDurationEnabled },
      );
      if (!result.success) {
        const { errors } = result;
        return data(
          { aktenzeichen, minDuration, responseDeadline, errors } satisfies ActionResult,
          {
            status: 400,
          },
        );
      }
      return redirect(confirmDraftPath(id));
    }
  }
}

export default function CreateTermin() {
  const {
    user,
    minDurationEnabled,
    draft,
    court,
    responseDeadline: savedDeadline,
    note,
  } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";

  // What the user just submitted wins over the saved draft.
  const aktenzeichen = result?.aktenzeichen ?? draft?.aktenzeichen ?? "";
  const minDuration = result?.minDuration ?? draft?.minDurationMinutes?.toString() ?? "";
  const responseDeadline = result?.responseDeadline ?? savedDeadline;
  const errors = result?.errors;
  const slots = draft?.slots ?? [];
  const participants = draft?.participants ?? [];
  const rowErrors = (index: number) => Object.values(errors?.rows[index] ?? {});

  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          {/* Pressing Enter in a field submits the first button, which has to be "Weiter". */}
          <button
            type="submit"
            name={INTENT}
            value={intent({ command: "next" })}
            hidden
            tabIndex={-1}
          />
          {draft && <input type="hidden" name="appointmentId" value={draft.id} />}
          <KernStack as="section" gap="md" aria-labelledby="verhandlungsdaten">
            <KernHeading size="large" level={1} id="verhandlungsdaten">
              Geben Sie die Verhandlungsdaten an
            </KernHeading>
            <FieldColumn size="small">
              <KernFormInput
                id="aktenzeichen"
                label="Aktenzeichen"
                error={errors?.aktenzeichen}
                name="aktenzeichen"
                defaultValue={aktenzeichen}
                // Remounts when a rejected submit brings back what was typed.
                key={aktenzeichen}
                autoComplete="off"
              />
            </FieldColumn>
            {minDurationEnabled && (
              <FieldColumn size="medium">
                <KernFormInput
                  id="minDuration"
                  label="Mindestdauer der Verhandlung in Minuten"
                  hint="Zum Beispiel 15, 30, 60, 90 oder 120. Kein Zeitfenster darf kürzer sein."
                  error={errors?.minDuration}
                  name="minDuration"
                  defaultValue={minDuration}
                  // Remounts when a rejected submit brings back what was typed.
                  key={minDuration}
                  width={4}
                  maxLength={4}
                  inputMode="numeric"
                  autoComplete="off"
                />
              </FieldColumn>
            )}
            {court ? (
              <KernDescriptionList column className="create-termin__court">
                <KernDescriptionListItem label="Gericht">{court.name}</KernDescriptionListItem>
              </KernDescriptionList>
            ) : (
              // An error once the judge tried to go on, a warning before.
              <KernAlert
                type={errors?.court ? "error" : "warning"}
                title="Kein Gericht zugeordnet"
                message={courtMessages.none}
              />
            )}
          </KernStack>

          <KernStack as="section" gap="md" aria-labelledby="verfahrensbeteiligte">
            <KernStack gap="xs">
              <KernHeading
                className="kern-m-none"
                size="medium"
                level={2}
                id="verfahrensbeteiligte"
              >
                Optional: Verfahrensbeteiligte
              </KernHeading>
              <KernBody className="kern-m-none">
                Alternativ zur SAFE-ID oder E-Mail-Adresse können Sie den Link zur Terminumfrage
                später selbst versenden.
              </KernBody>
            </KernStack>
            <DraftTable
              caption="Verfahrensbeteiligte"
              columns={["SAFE-ID / E-Mail-Adresse", "Name"]}
              rows={participants}
              empty="Sie haben keine Verfahrensbeteiligten hinzugefügt."
              renderCells={({ email, safeId, name }) => (
                <>
                  <KernCell className="create-termin__safe-id">
                    {safeId && <div>{safeId}</div>}
                    {email && <div>{email}</div>}
                  </KernCell>
                  <KernCell>{name}</KernCell>
                </>
              )}
              actions={({ id, email, safeId, name }) => {
                const label = `Person ${email ?? safeId ?? name}`;
                return [
                  {
                    intent: { command: "edit-person", id },
                    icon: "edit",
                    label: `${label} bearbeiten`,
                  },
                  {
                    intent: { command: "delete-person", id },
                    icon: "delete",
                    label: `${label} löschen`,
                  },
                ];
              }}
              add={{
                buttons: [
                  {
                    intent: { command: "add-person-safe-id" },
                    label: "Person mit SAFE-ID hinzufügen",
                  },
                  {
                    intent: { command: "add-person-email" },
                    label: "Person mit E-Mail-Adresse hinzufügen",
                  },
                ],
                limit: participants.length >= MAX_PARTICIPANTS,
                hint: `Sie können höchstens ${MAX_PARTICIPANTS} Personen angeben.`,
                hintId: "add-person-hint",
              }}
            />
          </KernStack>

          <KernStack as="section" gap="md" aria-labelledby="zeitfenster">
            <KernHeading size="medium" level={2} id="zeitfenster">
              Zeitfenster
            </KernHeading>

            <HolidayAlert holidays={slots.map(({ holiday }) => holiday)} />
            <BeforeDeadlineAlert count={slots.filter((slot) => slot.beforeDeadline).length} />

            <DraftTable
              caption="Zeitfenster"
              columns={["Datum", "Uhrzeit"]}
              rows={slots}
              empty="Sie haben keine Zeitfenster hinzugefügt."
              renderCells={({ id, date, time, holiday, beforeDeadline }, index) => (
                <>
                  <KernCell>
                    {date}
                    {holiday && <HolidayNote holiday={holiday} />}
                    {beforeDeadline && <BeforeDeadlineNote />}
                  </KernCell>
                  <KernCell>
                    {time}
                    {rowErrors(index).map((message, position) => (
                      <ErrorMessage id={`slot-${id}-error-${position}`} key={message}>
                        {message}
                      </ErrorMessage>
                    ))}
                  </KernCell>
                </>
              )}
              actions={({ id, date, time }) => {
                const label = `Zeitfenster ${date}, ${time}`;
                return [
                  {
                    intent: { command: "edit-slot", id },
                    icon: "edit",
                    label: `${label} bearbeiten`,
                  },
                  {
                    intent: { command: "copy-slot", id },
                    icon: "content-copy",
                    label: `${label} kopieren`,
                  },
                  {
                    intent: { command: "delete-slot", id },
                    icon: "delete",
                    label: `${label} löschen`,
                  },
                ];
              }}
              add={{
                buttons: [{ intent: { command: "add-slot" }, label: "Zeitfenster hinzufügen" }],
                limit: slots.length >= MAX_SLOTS,
                hint: `Sie können höchstens ${MAX_SLOTS} Zeitfenster angeben.`,
                hintId: "add-hint",
              }}
              error={errors?.slots ? { id: "slots-error", message: errors.slots } : undefined}
            />
          </KernStack>

          <ResponseDeadlineSection
            value={responseDeadline}
            note={note}
            error={errors?.responseDeadline}
          />

          <FormActions>
            <KernButton
              type="submit"
              name={INTENT}
              value={intent({ command: "cancel" })}
              style="secondary"
            >
              <KernLabel>Abbrechen</KernLabel>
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

const DEADLINE_QUESTION =
  "An welchem Tag sollen die Verfahrensbeteiligten spätestens ihre Verfügbarkeiten angeben?";
const DEADLINE_HINT = "Verfahrensbeteiligte können bis 23:59 Uhr an diesem Tag antworten.";

// The Rückmeldedatum: the last day the guests are asked to answer by. It ends at 23:59, which the
// hint says. A weekend or holiday is allowed but pointed out.
function ResponseDeadlineSection({
  value,
  note,
  error,
}: Readonly<{ value: DateInput; note: DeadlineDay | null; error?: string }>) {
  const describedBy = [
    "rueckmeldedatum-frage",
    "rueckmeldedatum-hint",
    note && "rueckmeldedatum-note",
    error && "rueckmeldedatum-error",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <KernStack as="section" gap="md" aria-labelledby="rueckmeldedatum">
      <KernHeading className="kern-m-none" size="medium" level={2} id="rueckmeldedatum">
        Rückmeldedatum
      </KernHeading>
      <KernStack gap="xs">
        <KernBody className="kern-m-none" bold id="rueckmeldedatum-frage">
          {DEADLINE_QUESTION}
        </KernBody>
        <DateField
          label="Rückmeldedatum"
          names={responseDeadlineFieldNames}
          value={value}
          invalid={Boolean(error)}
          describedBy={describedBy}
        />
        <p className="kern-hint kern-m-none" id="rueckmeldedatum-hint">
          {DEADLINE_HINT}
        </p>
        {note && <DeadlineDayNote id="rueckmeldedatum-note" day={note} />}
        {error && <ErrorMessage id="rueckmeldedatum-error">{error}</ErrorMessage>}
      </KernStack>
    </KernStack>
  );
}
