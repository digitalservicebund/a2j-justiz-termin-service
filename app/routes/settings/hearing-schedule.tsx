import type { ReactNode } from "react";
import { Form } from "react-router";

import { TimeField } from "~/components/shared/DateTimeField";
import { ErrorMessage } from "~/components/shared/ErrorMessage";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import {
  KernCell,
  KernColumn,
  KernRow,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "~/components/shared/kern/KernTable";
import { classNames } from "~/components/shared/kern/layout";
import type { Sitzungstag } from "~/core/domain/sitzungstag";
import { formatIsoWeekday } from "~/core/domain/time/format";
import { NEW_ITEM } from "~/lib/web/paths";

import { describeHours, hoursFieldNames, type HoursErrors, type HoursInput } from "./schema";

import "./hearing-schedule.css";

// The parts the settings and the setup share: the general Verhandlungszeiten, and the Sitzungstage
// with their Abweichende Verhandlungszeiten.

export const SCHEDULE_INTRO =
  "Ihre Zeitfenster-Vorschläge werden mit Ihren Angaben vorausgefüllt. Verfahrensbeteiligte sehen Ihre Sitzungstage, damit sie bei fehlender Übereinstimmung gezielt Abwesenheiten mitteilen können.";

// The submit buttons of a form name what they do in this field.
export const INTENT = "intent";
// The delete buttons of the rows submit "delete:<id>".
export const DELETE = "delete:";

// A row of the table, as the loaders build it.
export type SitzungstagRow = { id: string; weekday: string; hours: string | null };

export const toSitzungstagRow = ({ id, weekday, hours }: Sitzungstag): SitzungstagRow => ({
  id,
  weekday: formatIsoWeekday(weekday),
  hours: hours ? describeHours(hours) : null,
});

// The id of a Sitzungstag to delete, from the intent of the button, or undefined for another
// intent.
export function deleteIntentId(intent: FormDataEntryValue | null): string | undefined {
  if (typeof intent !== "string" || !intent.startsWith(DELETE) || intent === DELETE) {
    return undefined;
  }
  return intent.slice(DELETE.length);
}

// "Verhandlungszeiten - Optional", as KERN marks optional fields.
export function OptionalLabel({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      {children} <span className="hearing-schedule__optional">- Optional</span>
    </>
  );
}

// The errors shown under the times, in this order.
const timeGroups = ["start", "end", "range"] as const;

type HoursFieldsetProps = {
  // Prefix of the ids of the error messages.
  id: string;
  legend: ReactNode;
  values: HoursInput;
  errors: HoursErrors;
  // A message about the whole entry, shown after the ones about the times.
  extraError?: string;
};

// A start and an end time, "08:30 bis 16:00", with the messages about them below.
export function HoursFieldset({
  id,
  legend,
  values,
  errors,
  extraError,
}: Readonly<HoursFieldsetProps>) {
  const shown = [
    ...timeGroups
      .filter((group) => errors[group])
      .map((group) => ({ key: group, text: errors[group] })),
    ...(extraError ? [{ key: "extra", text: extraError }] : []),
  ];
  const errorId = (key: string) => `${id}-${key}-error`;

  // The messages describe the fieldset, so the times are only marked invalid.
  const timeInput = (label: string, group: "start" | "end") => (
    <TimeField
      label={label}
      names={hoursFieldNames[group]}
      value={{ hour: values[`${group}Hour`], minute: values[`${group}Minute`] }}
      invalid={Boolean(errors[group] || extraError || (group === "end" && errors.range))}
    />
  );

  return (
    <fieldset
      id={id}
      className={classNames("kern-fieldset", shown.length > 0 && "kern-fieldset--error")}
      aria-describedby={shown.map(({ key }) => errorId(key)).join(" ") || undefined}
    >
      <legend className="kern-label">{legend}</legend>
      <div className="kern-fieldset__body">
        <KernCluster gap="sm" align="end">
          {timeInput("Beginn", "start")}
          <span className="kern-body hearing-schedule__word">bis</span>
          {timeInput("Ende", "end")}
        </KernCluster>
      </div>
      {shown.map(({ key, text }) => (
        <ErrorMessage id={errorId(key)} key={key}>
          {text}
        </ErrorMessage>
      ))}
    </fieldset>
  );
}

// The empty form that the delete buttons of the table submit, wherever they stand. It sits outside
// the form of the times, so that Enter in a time field never deletes a Sitzungstag.
const DELETE_FORM = "sitzungstag-loeschen";

export function DeleteSitzungstagForm() {
  return <Form method="post" id={DELETE_FORM} hidden />;
}

type SitzungstageTableProps = {
  rows: readonly SitzungstagRow[];
  // Where a Sitzungstag is added (NEW_ITEM) or changed.
  editPath: (id: string) => string;
  pending: boolean;
  // The level of the heading "Sitzungstage" in the outline of the page.
  headingLevel: 2 | 3;
};

// "Sitzungstage - Optional", the button to add one, and the table of the judge's Sitzungstage.
// Render DeleteSitzungstagForm once on the page with it.
export function SitzungstageTable({
  rows,
  editPath,
  pending,
  headingLevel,
}: Readonly<SitzungstageTableProps>) {
  const Heading = `h${headingLevel}` as const;
  return (
    <KernStack gap="lg" align="start" className="kern-w-full">
      {/* As large as the legend of the times above, as in the design. */}
      <Heading className="kern-label kern-m-none">
        <OptionalLabel>Sitzungstage</OptionalLabel>
      </Heading>
      <KernLinkButton style="secondary" to={editPath(NEW_ITEM)}>
        <KernIcon name="add" />
        <KernLabel>Sitzungstag hinzufügen</KernLabel>
      </KernLinkButton>
      {/* On a narrow screen the table scrolls inside its own box instead of widening the page. */}
      <div className="hearing-schedule__table-scroll kern-w-full">
        <KernTable
          caption="Sitzungstage"
          hideCaption
          className="hearing-schedule__table kern-w-full"
        >
          <KernTableHead>
            <KernRow>
              <KernColumn>Sitzungstag</KernColumn>
              <KernColumn>Abweichende Verhandlungszeiten</KernColumn>
              <KernColumn variant="action">Aktionen</KernColumn>
            </KernRow>
          </KernTableHead>
          <KernTableBody>
            {rows.length === 0 ? (
              <KernRow>
                <KernCell colSpan={3} className="hearing-schedule__empty">
                  Sie haben keine Sitzungstage hinzugefügt.
                </KernCell>
              </KernRow>
            ) : (
              rows.map(({ id, weekday, hours }) => (
                <KernRow key={id}>
                  <KernCell>{weekday}</KernCell>
                  <KernCell className="hearing-schedule__times">{hours}</KernCell>
                  <KernCell variant="action">
                    <KernCluster wrap={false} gap="sm" justify="end">
                      <KernLinkButton
                        style="tertiary"
                        to={editPath(id)}
                        aria-label={`Sitzungstag ${weekday} bearbeiten`}
                      >
                        <KernIcon name="edit" />
                      </KernLinkButton>
                      <KernButton
                        type="submit"
                        form={DELETE_FORM}
                        name={INTENT}
                        value={`${DELETE}${id}`}
                        style="tertiary"
                        disabled={pending}
                        aria-label={`Sitzungstag ${weekday} löschen`}
                      >
                        <KernIcon name="delete" />
                      </KernButton>
                    </KernCluster>
                  </KernCell>
                </KernRow>
              ))
            )}
          </KernTableBody>
        </KernTable>
      </div>
    </KernStack>
  );
}

// The intro of the section, in both places.
export function ScheduleIntro() {
  return <KernBody className="kern-m-none">{SCHEDULE_INTRO}</KernBody>;
}
