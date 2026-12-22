import { type FormEvent, useRef } from "react";
import {
  data,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  useSubmit,
} from "react-router";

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
import { getCourt } from "~/adapters/users/richter.server";
import { getHearingSchedule } from "~/adapters/users/sitzungstage.server";
import { AppShell } from "~/components/shared/AppShell";
import { combineMessages } from "~/components/shared/combine-messages";
import { readDateField } from "~/components/shared/date-time-field";
import { DateField } from "~/components/shared/DateTimeField";
import { ErrorMessage } from "~/components/shared/ErrorMessage";
import { FlowPage } from "~/components/shared/FlowPage";
import { FieldColumn, FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernStack } from "~/components/shared/kern/KernStack";
import { KernCell } from "~/components/shared/kern/KernTable";
import { classNames } from "~/components/shared/kern/layout";
import { useScrollToFirstError } from "~/components/shared/use-scroll-to-first-error";
import { berlinDay } from "~/core/domain/time/time-zone";
import { getDb } from "~/database/database";
import { getOwnAppointment } from "~/lib/auth/appointment-guard.server";
import {
  confirmDraftPath,
  draftPath,
  NEW_ITEM,
  newParticipantPath,
  OVERVIEW_PATH,
  participantPath,
  sitzungstageSlotsPath,
  slotPath,
} from "~/lib/web/paths";
import { badRequest, notFound } from "~/lib/web/responses";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import { DeadlineDayNote, type DeadlineDay } from "./deadline-note";
import { DraftTable } from "./draft-table";
import { INTENT, intent, parseIntent } from "./intent";
import { MAX_PARTICIPANTS } from "./participant.schema";
import { deadlineDayOf, draftDeadlineDay } from "./response-deadline.server";
import {
  aktenzeichenProblem,
  parseResponseDeadline,
  responseDeadlineFieldNames,
  SLOT_ERROR_GROUPS,
  toDateInput,
  validateCreateTermin,
  type CreateTerminErrors,
  type DateInput,
} from "./schema";
import { proposeSitzungstage } from "./sitzungstag-proposals";
import { describeSlot, rangeToSlot } from "./slots";
import { useAutosave } from "./use-autosave";

import "./draft.css";

// The Rückmeldedatum the page shows: the one of the draft, else the judge's number of working
// days after today. With the reason it is not a working day, if it is not.
async function responseDeadlineOf(
  userId: string,
  courtCode: string | null | undefined,
  stored: Temporal.PlainDate | null | undefined,
) {
  const day = await draftDeadlineDay(userId, courtCode, stored);
  return { day, input: toDateInput(day), note: deadlineDayOf(courtCode, day) };
}

export async function loader({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  // A Terminanfrage belongs to the court of its judge, which only administrators assign. The page
  // does not show it, but the holidays and the Rückmeldedatum depend on it.
  const judgeCourt = await getCourt(getDb(), user.id);
  // Time slots can come from the judge's Sitzungstage, if there are days to propose.
  const sitzungstage =
    proposeSitzungstage(
      await getHearingSchedule(getDb(), user.id),
      berlinDay(Temporal.Now.instant()),
    ).length > 0;
  const draftId = new URL(request.url).searchParams.get("entwurf");
  if (!draftId) {
    const { input, note } = await responseDeadlineOf(user.id, judgeCourt, null);
    return { user, sitzungstage, draft: null, responseDeadline: input, note };
  }

  // The draft is the only place the entered data lives, so every visit reads it from there.
  const appointment = await getOwnAppointment(user.id, draftId, {
    status: "draft",
    otherwise: OVERVIEW_PATH,
  });
  // A draft takes the court of its judge every time it is saved, so that court counts, also for a
  // draft that still has another one.
  const courtCode = judgeCourt;
  const deadline = await responseDeadlineOf(user.id, courtCode, appointment.responseDeadline);
  return {
    user,
    sitzungstage,
    responseDeadline: deadline.input,
    note: deadline.note,
    draft: {
      id: appointment.id,
      aktenzeichen: appointment.aktenzeichen,
      participants: await listParticipants(getDb(), user.id, appointment.id),
      slots: appointment.slots.map((slot) => ({
        id: slot.id,
        ...describeSlot(slot),
        // Lets the server say which row a problem belongs to.
        input: rangeToSlot(slot),
      })),
    },
  };
}

type ActionResult = {
  // The draft, also one the submit just started: the form then saves into it.
  draftId: string | null;
  aktenzeichen: string;
  responseDeadline: DateInput;
  errors: {
    aktenzeichen?: string;
    responseDeadline?: string;
    slots?: string;
    rows: CreateTerminErrors["rows"];
  };
};

// Every button of the form but "Abbrechen" saves the draft with what can be read of the fields, so
// nothing typed is lost on the way to another page; with JavaScript the page also saves it while
// the judge types ("autosave"). A field that cannot be read keeps what the draft had and shows its
// problem. The intent says what the user asked for; the buttons of a row carry its id.
export async function action({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  const db = getDb();
  const formData = await request.formData();
  // Checked before anything is saved, so a request no button can send changes nothing.
  const submitted = parseIntent(formData.get(INTENT));
  if (!submitted) throw badRequest();
  const aktenzeichen = String(formData.get("aktenzeichen") ?? "");
  const responseDeadline = readDateField(formData, responseDeadlineFieldNames);
  const draftIdValue = formData.get("appointmentId");
  const draftId = typeof draftIdValue === "string" ? draftIdValue : "";

  // "Abbrechen" saves nothing more. The Terminanfrage stays as it was last saved, unless nothing
  // was entered into it: then it leaves no empty entry in the overview.
  if (submitted.command === "cancel") {
    if (draftId) await deleteDraftIfEmpty(db, user.id, draftId);
    return redirect(OVERVIEW_PATH);
  }

  const final = submitted.command === "next";
  const problem = aktenzeichenProblem(aktenzeichen, { required: final });
  // Saving a draft keeps an empty Rückmeldedatum empty; "Weiter" checks it with the rest.
  const deadline = parseResponseDeadline(responseDeadline);
  // The draft always takes the judge's court, so a court assigned meanwhile is the one it gets.
  const courtCode = await getCourt(db, user.id);

  // What can be saved. An Aktenzeichen that is too long, or a Rückmeldedatum that cannot be read,
  // leaves the draft's own as it is.
  const stored = draftId ? await getAppointment(db, user.id, draftId) : undefined;
  if (draftId && stored?.status !== "draft") throw notFound();
  // Saving needs nothing filled in, so an empty field is saved as empty.
  const fits = aktenzeichenProblem(aktenzeichen, { required: false }) === undefined;
  const details = {
    aktenzeichen: fits ? aktenzeichen.trim() : (stored?.aktenzeichen ?? ""),
    courtCode,
    responseDeadline: deadline.problem === undefined ? deadline.day : undefined,
  };
  // A new draft starts once the judge entered something, or adds a row, which needs one. The
  // proposed Rückmeldedatum does not count: the judge did not enter it.
  const entered = aktenzeichen.trim() !== "";
  const needsDraft = !["autosave", "next"].includes(submitted.command);
  let id = draftId;
  if (id) {
    if (!(await updateDraftDetails(db, user.id, id, details))) throw notFound();
  } else if (entered || needsDraft) {
    id = await createDraftAppointment(db, user.id, details);
  }

  const result = (errors: Partial<ActionResult["errors"]>) =>
    ({
      draftId: id || null,
      aktenzeichen,
      responseDeadline,
      errors: { rows: {}, ...errors },
    }) satisfies ActionResult;
  // The page goes on as it is; only a draft just started matters to it.
  if (submitted.command === "autosave") return data(result({}));

  const rejected = (errors: Partial<ActionResult["errors"]>) =>
    data(result(errors), { status: 400 });
  // Everything that keeps the draft from going on to the review, the saved slots included.
  const reviewProblems = (day: Temporal.PlainDate | null) => {
    const result = validateCreateTermin({
      aktenzeichen,
      courtCode,
      slots: stored?.slots.map(rangeToSlot) ?? [],
      responseDeadline: day,
    });
    return result.success ? undefined : result.errors;
  };
  if (problem || deadline.problem !== undefined) {
    if (!final) {
      return rejected({ aktenzeichen: problem, responseDeadline: deadline.problem });
    }
    // "Weiter" names every problem at once, the slots included. For a field that could not be
    // read, its own message wins over what the check makes of it.
    const errors = reviewProblems(deadline.problem === undefined ? deadline.day : null);
    return rejected({
      ...errors,
      aktenzeichen: problem ?? errors?.aktenzeichen,
      responseDeadline: deadline.problem ?? errors?.responseDeadline,
    });
  }

  switch (submitted.command) {
    case "add-slot":
      return redirect(slotPath(id, NEW_ITEM));
    case "pick-sitzungstage":
      return redirect(sitzungstageSlotsPath(id));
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
      const errors = reviewProblems(deadline.day);
      if (errors) return rejected(errors);
      return redirect(confirmDraftPath(id));
    }
  }
}

// An autosave is not something the judge did: the page stays as it is, with the fields as typed,
// and the loader is not asked again.
export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: {
  formData?: FormData;
  defaultShouldRevalidate: boolean;
}) {
  return formData?.get(INTENT) === intent({ command: "autosave" })
    ? false
    : defaultShouldRevalidate;
}

export default function CreateTermin() {
  const {
    user,
    sitzungstage,
    draft,
    responseDeadline: savedDeadline,
    note,
  } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";

  // What the user just submitted wins over the saved draft.
  const aktenzeichen = result?.aktenzeichen ?? draft?.aktenzeichen ?? "";
  const responseDeadline = result?.responseDeadline ?? savedDeadline;
  const errors = result?.errors;
  const slots = draft?.slots ?? [];
  const participants = draft?.participants ?? [];
  // Every problem of a row in one message.
  const rowError = (index: number) => {
    const row = errors?.rows[index] ?? {};
    return combineMessages(SLOT_ERROR_GROUPS.map((group) => row[group]));
  };
  const form = useRef<HTMLFormElement>(null);
  useScrollToFirstError(form, errors);
  const { draftId, onSubmit } = useAutosave(form, result?.draftId ?? draft?.id ?? null);
  const submit = useSubmit();
  // Deleting a row keeps the page where it is, instead of going back to its top. Without
  // JavaScript the page loads anew at its top.
  const submitKeepingPlace = (event: FormEvent<HTMLFormElement>) => {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (!(submitter instanceof HTMLButtonElement)) return onSubmit(event);
    const command = parseIntent(submitter.value)?.command;
    if (command === "delete-slot" || command === "delete-person") {
      event.preventDefault();
      void submit(submitter, { method: "post", preventScrollReset: true });
      return;
    }
    onSubmit(event);
  };

  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate ref={form} onSubmit={submitKeepingPlace}>
          {/* Pressing Enter in a field submits the first button, which has to be "Weiter". */}
          <button
            type="submit"
            name={INTENT}
            value={intent({ command: "next" })}
            hidden
            tabIndex={-1}
          />
          {draftId && <input type="hidden" name="appointmentId" value={draftId} />}
          <KernStack as="section" gap="md" aria-labelledby="verhandlungsdaten">
            <KernHeading size="large" level={1} id="verhandlungsdaten">
              Geben Sie die Verhandlungsdaten für die Terminanfrage an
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
          </KernStack>

          <section aria-labelledby="verfahrensbeteiligte">
            <DraftTable
              heading={
                <KernStack gap="xs">
                  <KernHeading
                    className="kern-m-none"
                    size="medium"
                    level={2}
                    id="verfahrensbeteiligte"
                  >
                    Optional: Verfahrensbeteiligte einladen
                  </KernHeading>
                  <KernBody className="kern-m-none">
                    Verfahrensbeteiligte, die Sie hinzufügen, erhalten eine Terminanfrage vom
                    Verhandlungstermin-Finder. Alternativ zur direkten Einladung können Sie einen
                    Link zur Umfrage kopieren. Den Link erhalten Sie im letzten Schritt.
                  </KernBody>
                </KernStack>
              }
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
                limit: {
                  reached: participants.length >= MAX_PARTICIPANTS,
                  hint: `Sie können höchstens ${MAX_PARTICIPANTS} Personen angeben.`,
                  hintId: "add-person-hint",
                },
              }}
            />
          </section>

          <section aria-labelledby="zeitfenster">
            <DraftTable
              heading={
                <>
                  <KernHeading className="kern-m-none" size="medium" level={2} id="zeitfenster">
                    Zeitfenster anbieten
                  </KernHeading>
                </>
              }
              caption="Zeitfenster"
              columns={["Datum", "Uhrzeit"]}
              rows={slots}
              empty="Sie haben keine Zeitfenster hinzugefügt."
              renderCells={({ id, date, time }, index) => (
                <>
                  {/* Holidays and days before the Rückmeldedatum were pointed out where the
                      Zeitfenster was entered. */}
                  <KernCell>{date}</KernCell>
                  <KernCell>
                    {time}
                    {rowError(index) && (
                      <ErrorMessage id={`slot-${id}-error`}>{rowError(index)}</ErrorMessage>
                    )}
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
                // Without Sitzungstage to propose, the page offers no days to pick.
                buttons: [
                  ...(sitzungstage
                    ? [
                        {
                          intent: { command: "pick-sitzungstage" } as const,
                          label: "Zeitfenster aus Sitzungstagen wählen",
                        },
                      ]
                    : []),
                  { intent: { command: "add-slot" }, label: "Zeitfenster manuell hinzufügen" },
                ],
              }}
              error={errors?.slots ? { id: "slots-error", message: errors.slots } : undefined}
            />
          </section>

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
const DEADLINE_HINT = "Verfahrensbeteiligte können an diesem Tag bis 23:59 Uhr antworten.";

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
    <KernStack
      as="section"
      gap="md"
      aria-labelledby="rueckmeldedatum"
      // A problem marks the whole section with KERN's error border, as in the design.
      className={classNames("create-termin__error-group", error && "kern-fieldset--error")}
    >
      <KernHeading className="kern-m-none" size="medium" level={2} id="rueckmeldedatum">
        Gewünschtes Rückmeldedatum
      </KernHeading>
      <KernStack gap="xs">
        <KernBody className="kern-m-none" bold id="rueckmeldedatum-frage">
          {DEADLINE_QUESTION}
        </KernBody>
        <p className="kern-hint kern-m-none" id="rueckmeldedatum-hint">
          {DEADLINE_HINT}
        </p>
        <DateField
          label="Rückmeldedatum"
          names={responseDeadlineFieldNames}
          value={value}
          invalid={Boolean(error)}
          describedBy={describedBy}
        />
        {note && <DeadlineDayNote id="rueckmeldedatum-note" day={note} />}
        {error && <ErrorMessage id="rueckmeldedatum-error">{error}</ErrorMessage>}
      </KernStack>
    </KernStack>
  );
}
