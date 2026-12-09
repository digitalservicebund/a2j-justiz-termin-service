import { useLoaderData } from "react-router";

import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernFieldset } from "~/components/shared/kern/KernFieldset";
import { KernFormCheck } from "~/components/shared/kern/KernFormCheck";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { classNames, clusterClassName, resetClassName } from "~/components/shared/kern/layout";
import type { TimeOfDayPreference } from "~/core/domain/window-review.server";
import { selectPath } from "~/lib/web/paths";

import { ChoicePage } from "./choice-page";
import { whoIs } from "./people";
import {
  defaultQuery,
  parseDuration,
  readReviewQuery,
  reviewMessages,
  reviewParams,
  reviewPath,
  reviewSearch,
  timeOfDayLabels,
  timeOfDayValues,
  weekdayValues,
} from "./review.schema";
import { loadChoice } from "./select.server";

import "./select.css";

type Params = { params: { appointmentId?: string } };

// "Passen Sie die Filter an": the filters of "Zeitfenster überprüfen", filled with those of the
// search. "Speichern" sends them to the windows by GET, so they stay in the address only.
export async function loader({ request, params }: { request: Request } & Params) {
  const { user, id, facts, people, hasSitzungstage } = await loadChoice(request, params);
  const query = readReviewQuery(new URL(request.url).searchParams);
  const invalid = parseDuration(query.duration) === undefined;
  const required = query.required === null ? null : new Set(query.required);
  return {
    user,
    appointment: facts,
    people: people.map((person) => ({
      id: person.id,
      label: whoIs(person),
      checked: required === null || required.has(person.id),
    })),
    timeOfDay: query.timeOfDay,
    hasSitzungstage,
    sitzungstageOnly: query.sitzungstageOnly,
    duration: query.duration,
    error: invalid ? reviewMessages.duration : null,
    action: selectPath(id),
    // Leaving the page keeps the filters as they were, without a Mindestdauer that is no duration.
    overviewSearch: reviewSearch(invalid ? { ...query, duration: defaultQuery.duration } : query),
  };
}

const timesOfDay = ["any", "morning", "afternoon"] as const satisfies TimeOfDayPreference[];

export default function ReviewFilters() {
  const {
    user,
    appointment,
    people,
    timeOfDay,
    hasSitzungstage,
    sitzungstageOnly,
    duration,
    error,
    action,
    overviewSearch,
  } = useLoaderData<typeof loader>();
  const fieldsetClass = classNames("overview-select__fieldset", resetClassName);
  return (
    <ChoicePage user={user} appointment={appointment} overviewSearch={overviewSearch}>
      <FormStack method="get" action={action} noValidate>
        <KernHeading size="large" level={1}>
          Passen Sie die Filter an
        </KernHeading>

        <KernFieldset id="teilnahmepflicht" legend="Teilnahmepflicht" className={fieldsetClass}>
          {/* Sent with every submit, so that no box ticked differs from the default. */}
          <input type="hidden" name={reviewParams.required} value="" />
          {people.map(({ id, label, checked }) => (
            <KernFormCheck
              key={id}
              id={`pflicht-${id}`}
              type="checkbox"
              label={label}
              name={reviewParams.required}
              value={id}
              defaultChecked={checked}
            />
          ))}
        </KernFieldset>

        <KernFieldset id="zeit" legend="Zeitliche Präferenz" className={fieldsetClass}>
          {timesOfDay.map((value) => (
            <KernFormCheck
              key={value}
              id={`zeit-${value}`}
              type="radio"
              label={timeOfDayLabels[value]}
              name={reviewParams.timeOfDay}
              value={timeOfDayValues[value]}
              defaultChecked={timeOfDay === value}
            />
          ))}
        </KernFieldset>

        {hasSitzungstage && (
          <KernFieldset id="wochentag" legend="Wochentag" className={fieldsetClass}>
            <KernFormCheck
              id="wochentag-sitzungstage"
              type="radio"
              label="Sitzungstage"
              name={reviewParams.weekday}
              value={weekdayValues.sitzungstage}
              defaultChecked={sitzungstageOnly}
            />
            <KernFormCheck
              id="wochentag-alle"
              type="radio"
              label="Keine Präferenz"
              name={reviewParams.weekday}
              value={weekdayValues.all}
              defaultChecked={!sitzungstageOnly}
            />
          </KernFieldset>
        )}

        <KernFieldset
          id="mindestdauer"
          legend={
            <>
              Mindestdauer <span className="overview-select__optional">- Optional</span>
            </>
          }
          className={fieldsetClass}
          error={error ?? undefined}
        >
          <KernCluster wrap={false} gap="sm" align="end">
            <KernFormInput
              id={reviewParams.hours}
              name={reviewParams.hours}
              label="Stunden"
              compactLabel
              width={2}
              invalid={Boolean(error)}
              inputMode="numeric"
              autoComplete="off"
              maxLength={2}
              defaultValue={duration.hours}
            />
            <span
              className={classNames(
                "overview-select__colon",
                clusterClassName({ wrap: false, align: "center" }),
              )}
              aria-hidden="true"
            >
              :
            </span>
            <KernFormInput
              id={reviewParams.minutes}
              name={reviewParams.minutes}
              label="Minuten"
              compactLabel
              width={2}
              invalid={Boolean(error)}
              inputMode="numeric"
              autoComplete="off"
              maxLength={2}
              defaultValue={duration.minutes}
            />
          </KernCluster>
        </KernFieldset>

        <FormActions>
          <KernLinkButton style="secondary" to={reviewPath(appointment.id, overviewSearch)}>
            Abbrechen
          </KernLinkButton>
          <KernButton type="submit">Speichern</KernButton>
        </FormActions>
      </FormStack>
    </ChoicePage>
  );
}
