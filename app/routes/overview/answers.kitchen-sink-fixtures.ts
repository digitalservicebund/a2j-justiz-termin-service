import type { Slot } from "~/core/domain/availability";
import { personAnswersPath } from "~/lib/web/paths";
import { judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import { slotRows, type Person, type PersonRow } from "./answers";

// Sample people and Zeitfenster of the kitchen-sink entries of the court's pages of a published
// Terminanfrage, after the example of Figma: three guests the judge listed and one person who
// answered behind the general link.

export const appointmentId = "kitchen-sink-appointment";

export const appointment = {
  id: appointmentId,
  aktenzeichen: "574 C 2/99",
  court: "Court X",
  responseDeadline,
};

export { judge };

// 10:00 to 14:00, 09:00 to 11:00, 14:00 to 17:00 and 15:30 to 17:00 Berlin time in November are an
// hour earlier in UTC.
export const slots: Slot[] = [
  {
    id: "s1",
    start: Temporal.Instant.from("2099-11-09T09:00:00Z"),
    end: Temporal.Instant.from("2099-11-09T13:00:00Z"),
  },
  {
    id: "s2",
    start: Temporal.Instant.from("2099-11-11T08:00:00Z"),
    end: Temporal.Instant.from("2099-11-11T10:00:00Z"),
  },
  {
    id: "s3",
    start: Temporal.Instant.from("2099-11-11T13:00:00Z"),
    end: Temporal.Instant.from("2099-11-11T16:00:00Z"),
  },
  {
    id: "s4",
    start: Temporal.Instant.from("2099-11-13T14:30:00Z"),
    end: Temporal.Instant.from("2099-11-13T16:00:00Z"),
  },
];

export const windows = slotRows(appointmentId, slots);

const guest = (person: Omit<Person, "viaGeneralLink">): Person => ({
  ...person,
  viaGeneralLink: false,
});

export const personA = guest({
  id: "p1",
  email: "person.a@example.com",
  safeId: null,
  name: "Person A",
});
export const personB = guest({
  id: "p2",
  email: null,
  safeId: "DE.Justiz.00000000-0000-0000-0000-000000000000.0000",
  name: null,
});
export const guestC = guest({ id: "p3", email: "guest.c@example.com", safeId: null, name: null });
export const personD: Person = {
  id: "p4",
  email: null,
  safeId: null,
  name: "Person D",
  viaGeneralLink: true,
};

const row = (person: Person, shared: string, extra: Partial<PersonRow> = {}): PersonRow => ({
  ...person,
  shared,
  href: personAnswersPath(appointmentId, person.id),
  invitation: null,
  resend: [],
  ...extra,
});

// Nobody has answered yet; the general link has no answers either, so Person D is not there yet.
export const peopleWithoutAnswers: PersonRow[] = [
  row(personA, "Keine Rückmeldung"),
  row(personB, "Keine Rückmeldung"),
  row(guestC, "Keine Rückmeldung"),
];

// Some answered, Person B not yet.
export const peopleWaiting: PersonRow[] = [
  row(personA, "Verfügbarkeiten, Abwesenheiten"),
  row(personB, "Keine Rückmeldung"),
  row(guestC, "Verfügbarkeiten"),
  row(personD, "Verfügbarkeiten, Abwesenheiten"),
];

// Everyone answered; Person B is available in no Zeitfenster and shared no Abwesenheiten.
export const peopleAllShared: PersonRow[] = [
  row(personA, "Verfügbarkeiten, Abwesenheiten"),
  row(personB, "Keine Angaben geteilt"),
  row(guestC, "Verfügbarkeiten"),
  row(personD, "Verfügbarkeiten, Abwesenheiten"),
];

// The ERV invitation of Person B did not go out and can be sent again; Guest C was not invited.
export const peopleWithInvitationProblems: PersonRow[] = [
  row(personA, "Keine Rückmeldung"),
  row(personB, "Keine Rückmeldung", { invitation: "failed", resend: ["erv"] }),
  row({ ...guestC, email: null, name: "Guest C" }, "Keine Rückmeldung", { invitation: "none" }),
];
