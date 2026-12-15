import { KernBody } from "~/components/shared/kern/KernBody";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { ResponseDeadlineItem } from "~/components/shared/ResponseDeadlineItem";
import { ReviewPage } from "~/components/shared/ReviewPage";
import type { Holiday } from "~/core/domain/court/holidays.server";
import { dayBeforeDeadlineEnds } from "~/core/domain/time/response-deadline";
import { dayFromWire } from "~/core/domain/time/wire";

import { BeforeDeadlineAlert, BeforeDeadlineNote } from "./deadline-note";
import { HolidayAlert, HolidayNote } from "./holiday-note";
import { formatMinutes, type CreateTerminValues } from "./schema";
import { dayKey, groupSlotsByDay } from "./slot-days";

import "./draft.css";

type ReviewPerson = {
  id: string;
  email: string | null;
  safeId: string | null;
  name: string | null;
};

// "a@example.com", "Person A" or "a@example.com, SAFE-ID: DE.Example.1, Person A".
const describePerson = ({ email, safeId, name }: ReviewPerson) =>
  [email, safeId && `SAFE-ID: ${safeId}`, name].filter(Boolean).join(", ");

export function CreateTerminReview({
  values,
  court,
  participants,
  holidays,
}: Readonly<{
  // The Rückmeldedatum as "YYYY-MM-DD", as the loader sends it.
  values: Omit<CreateTerminValues, "responseDeadline"> & { responseDeadline: string | null };
  // The name of the court.
  court: string | null;
  participants: ReviewPerson[];
  // The public holidays at the court on the days of the slots, by day "YYYY-MM-DD".
  holidays: Record<string, Holiday>;
}>) {
  const days = groupSlotsByDay(values.slots);
  // Every slot on a day up to the Rückmeldedatum starts before the deadline ends.
  const { responseDeadline } = values;
  const beforeDeadline = (day: string) =>
    responseDeadline !== null &&
    dayBeforeDeadlineEnds(dayFromWire(day), dayFromWire(responseDeadline));
  return (
    <ReviewPage
      sections={[
        {
          id: "verhandlungsdaten",
          title: "Verhandlungsdaten",
          children: (
            <KernDescriptionList>
              <KernDescriptionListItem label="Aktenzeichen">
                {values.aktenzeichen}
              </KernDescriptionListItem>
              {court && <KernDescriptionListItem label="Gericht">{court}</KernDescriptionListItem>}
              {values.minDurationMinutes !== null && (
                <KernDescriptionListItem label="Mindestdauer">
                  {formatMinutes(values.minDurationMinutes)}
                </KernDescriptionListItem>
              )}
              <ResponseDeadlineItem day={values.responseDeadline} />
            </KernDescriptionList>
          ),
        },
        {
          id: "verfahrensbeteiligte",
          title: "Verfahrensbeteiligte",
          children:
            participants.length === 0 ? (
              <KernBody>Sie haben keine Verfahrensbeteiligten angegeben.</KernBody>
            ) : (
              <ul className="review-page__list">
                {participants.map((person) => (
                  <li key={person.id}>{describePerson(person)}</li>
                ))}
              </ul>
            ),
        },
        {
          id: "zeitfenster",
          title: "Zeitfenster",
          children: (
            <>
              <HolidayAlert holidays={values.slots.map((slot) => holidays[dayKey(slot)] ?? null)} />
              <BeforeDeadlineAlert
                count={values.slots.filter((slot) => beforeDeadline(dayKey(slot))).length}
              />
              <KernDescriptionList>
                {days.map(({ key, label, times }) => (
                  <KernDescriptionListItem key={key} label={label}>
                    <ul className="review-page__list">
                      {times.map((time) => (
                        <li key={time}>{time}</li>
                      ))}
                    </ul>
                    {holidays[key] && <HolidayNote holiday={holidays[key]} />}
                    {beforeDeadline(key) && <BeforeDeadlineNote />}
                  </KernDescriptionListItem>
                ))}
              </KernDescriptionList>
            </>
          ),
        },
      ]}
      submit={{ label: "Terminanfrage erstellen", intent: "create" }}
    />
  );
}
