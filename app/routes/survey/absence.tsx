import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { addAbsence, listAbsences, updateAbsence } from "~/adapters/appointments/absences.server";
import { combineMessages } from "~/components/shared/combine-messages";
import { readDateField, type DateFieldNames } from "~/components/shared/date-time-field";
import { DateField } from "~/components/shared/DateTimeField";
import { ErrorMessage } from "~/components/shared/ErrorMessage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import {
  emptyDayInput,
  isAbsenceKind,
  kindOf,
  toDayInput,
  validateAbsence,
  type AbsenceErrors,
  type AbsenceInput,
  type AbsenceKind,
} from "~/core/domain/absence";
import { courtName } from "~/core/domain/court/court";
import { dayToWire } from "~/core/domain/time/wire";
import { getDb } from "~/database/database";
import { NEW_ITEM, surveyAbsencesPath } from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import { AbsenceLayout } from "./absence-layout";
import { requireAnsweredGuest } from "./absences.server";

type Args = { request: Request; params: { token?: string; absenceId?: string } };

// The guest, their Abwesenheiten, and the one the page changes. A new one is a single day or a
// range, as "art" says; a stored one keeps its form. Anything else is not found.
async function load(args: Args) {
  const guest = await requireAnsweredGuest(args);
  const all = await listAbsences(getDb(), guest.participantId);
  const current = all.find(({ id }) => id === args.params.absenceId);
  const isNew = args.params.absenceId === NEW_ITEM;
  if (!isNew && !current) throw notFound();
  const art = new URL(args.request.url).searchParams.get("art");
  const kind: AbsenceKind | undefined = current
    ? kindOf(current)
    : isAbsenceKind(art)
      ? art
      : undefined;
  if (!kind) throw notFound();
  return { ...guest, current, kind, others: all.length - (current ? 1 : 0) };
}

const names = {
  start: { name: "start", day: "startDay", month: "startMonth", year: "startYear" },
  end: { name: "end", day: "endDay", month: "endMonth", year: "endYear" },
} as const satisfies Record<"start" | "end", DateFieldNames>;

export async function loader(args: Args) {
  const { token, survey, participantId, current, kind } = await load(args);
  const values: AbsenceInput = current
    ? { start: toDayInput(current.start), end: toDayInput(current.end) }
    : { start: emptyDayInput, end: emptyDayInput };
  return {
    aktenzeichen: survey.aktenzeichen,
    court: courtName(survey.courtCode) ?? null,
    responseDeadline: dayToWire(survey.responseDeadline),
    kind,
    editing: Boolean(current),
    values,
    cancelPath: surveyAbsencesPath(token, participantId),
  };
}

type ActionResult = { values: AbsenceInput; errors: AbsenceErrors };

export async function action(args: Args) {
  const { token, participantId, current, kind, others } = await load(args);
  const form = await args.request.formData();
  const values: AbsenceInput = {
    start: readDateField(form, names.start),
    end: kind === "zeitraum" ? readDateField(form, names.end) : emptyDayInput,
  };
  const result = validateAbsence(values, { kind, now: Temporal.Now.instant(), others });
  if (!result.success) {
    return data({ values, errors: result.errors } satisfies ActionResult, { status: 400 });
  }

  const db = getDb();
  if (current) {
    if (!(await updateAbsence(db, participantId, current.id, result.days))) throw notFound();
  } else {
    await addAbsence(db, participantId, result.days);
  }
  return redirect(surveyAbsencesPath(token, participantId));
}

const errorId = (field: keyof AbsenceErrors) => `abwesenheit-${field}-error`;
const DATE_ERROR_ID = errorId("start");

export default function SurveyAbsence() {
  const {
    aktenzeichen,
    court,
    responseDeadline,
    kind,
    editing,
    values: saved,
    cancelPath,
  } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  // What the guest just submitted wins over the stored Abwesenheit.
  const values = result?.values ?? saved;
  const errors: AbsenceErrors = result?.errors ?? {};

  // Every problem of the dates in one message under them.
  const dateError = combineMessages([errors.start, errors.end]);
  const dateField = (field: "start" | "end", label: string) => (
    <DateField
      label={label}
      names={names[field]}
      value={values[field]}
      invalid={Boolean(errors[field])}
      describedBy={errors[field] ? DATE_ERROR_ID : undefined}
    />
  );

  return (
    <AbsenceLayout aktenzeichen={aktenzeichen} court={court} responseDeadline={responseDeadline}>
      <FormStack method="post" noValidate>
        <KernStack gap="sm">
          <KernBody size="small" bold muted className="kern-m-none">
            Abwesenheiten
          </KernBody>
          <KernHeading size="large" level={1}>
            {editing ? "Ändern Sie Ihre Abwesenheit" : "Fügen Sie Ihre Abwesenheit hinzu"}
          </KernHeading>
        </KernStack>

        {errors.form && <ErrorMessage id={errorId("form")}>{errors.form}</ErrorMessage>}

        {/* KERN's error border marks the dates and the message under them. */}
        <KernStack gap="lg" className={dateError ? "kern-fieldset--error" : undefined}>
          {kind === "tag" ? (
            dateField("start", "Datum")
          ) : (
            <>
              {dateField("start", "Startdatum")}
              {dateField("end", "Enddatum")}
            </>
          )}
          {dateError && <ErrorMessage id={DATE_ERROR_ID}>{dateError}</ErrorMessage>}
        </KernStack>

        <FormActions>
          <KernLinkButton style="secondary" to={cancelPath}>
            <KernLabel>Abbrechen</KernLabel>
          </KernLinkButton>
          <KernButton type="submit" disabled={pending}>
            Speichern
          </KernButton>
        </FormActions>
      </FormStack>
    </AbsenceLayout>
  );
}
