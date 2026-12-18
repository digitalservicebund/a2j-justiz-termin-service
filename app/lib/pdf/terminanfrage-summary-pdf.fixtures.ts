import { toAnsweredSlot, type Slot, type SlotResponse } from "../../core/domain/availability.ts";
import type {
  SummaryGuest,
  SummaryMessage,
  TerminanfrageSummary,
} from "../../core/domain/terminanfrage-summary.ts";
import type { TimeRange } from "../../core/domain/time/time-range.ts";

// One Terminanfrage with every case the Zusammenfassung knows, for the kitchen sink and the tests:
// guests with only a name, only an e-mail address, only a SAFE-ID or all three, guests of the
// general link, answers of every kind, Abwesenheiten, and messages on every channel that went out,
// failed for each reason, or are still waiting. It is long enough for several pages.

// 14:30 in Berlin.
export const fixtureNow = Temporal.Instant.from("2026-10-20T12:30:00Z");

const at = (iso: string) => Temporal.Instant.from(iso);
const day = (iso: string) => Temporal.PlainDate.from(iso);
const range = (start: string, end: string): TimeRange => ({ start: at(start), end: at(end) });

const SAFE_ID_C = "DE.Example.00000000-0000-4000-8000-00000000000c.0001";
const SAFE_ID_D = "DE.Example.00000000-0000-4000-8000-00000000000d.0001";
const SAFE_ID_G = "DE.Example.00000000-0000-4000-8000-00000000000a.0001";
const SAFE_ID_I = "DE.Example.00000000-0000-4000-8000-00000000000b.0001";

// Berlin is on CET from 25 October 2026: 09:00 there is 08:00 UTC.
const slots: Slot[] = [
  { id: "s1", ...range("2026-10-26T08:00:00Z", "2026-10-26T11:00:00Z") },
  { id: "s2", ...range("2026-10-27T08:00:00Z", "2026-10-27T12:00:00Z") },
  { id: "s3", ...range("2026-10-28T12:00:00Z", "2026-10-28T15:00:00Z") },
  { id: "s4", ...range("2026-10-29T08:00:00Z", "2026-10-29T10:30:00Z") },
  { id: "s5", ...range("2026-11-02T08:00:00Z", "2026-11-02T15:00:00Z") },
  { id: "s6", ...range("2026-11-04T09:00:00Z", "2026-11-04T11:00:00Z") },
];

// The Termin, chosen within s2: 10:00 to 11:30 in Berlin.
const confirmed = range("2026-10-27T09:00:00Z", "2026-10-27T10:30:00Z");

const message = (
  kind: SummaryMessage["kind"],
  channel: SummaryMessage["channel"],
  sentAt: string,
  status: SummaryMessage["status"] = "sent",
  failure: string | null = null,
): SummaryMessage => ({ kind, channel, at: at(sentAt), status, failure });

const guest = (fields: Partial<SummaryGuest> & Pick<SummaryGuest, "id">): SummaryGuest => ({
  name: null,
  email: null,
  safeId: null,
  viaGeneralLink: false,
  answeredAt: null,
  messages: [],
  absences: [],
  ...fields,
});

const guests: SummaryGuest[] = [
  // Name and e-mail address; the invitation went out and the guest is available throughout.
  guest({
    id: "a",
    name: "Person A",
    email: "person.a@example.com",
    answeredAt: at("2026-09-29T07:12:00Z"),
    messages: [message("invitation", "email", "2026-09-28T13:05:00Z")],
  }),
  // Only an e-mail address; the first invitation bounced, the second went out. Available part of
  // the time.
  guest({
    id: "b",
    email: "person.b@example.com",
    answeredAt: at("2026-10-02T15:40:00Z"),
    messages: [
      message("invitation", "email", "2026-09-28T13:05:00Z", "failed", "bounced"),
      message("invitation", "email", "2026-09-30T08:20:00Z"),
    ],
  }),
  // Only a SAFE-ID; the ERV did not know it, so the judge invited the guest outside the app. Not
  // available on most days, with Abwesenheiten.
  guest({
    id: "c",
    safeId: SAFE_ID_C,
    answeredAt: at("2026-10-05T09:01:00Z"),
    messages: [
      message(
        "invitation",
        "erv",
        "2026-09-28T13:06:00Z",
        "failed",
        "https://schemas.service.justiz.de/basisdienst/erv/problems/receiver-unknown",
      ),
      message("invitation", "manual", "2026-09-29T10:00:00Z"),
    ],
    absences: [
      { start: day("2026-11-02"), end: day("2026-11-02") },
      { start: day("2026-11-16"), end: day("2026-11-27") },
      { start: day("2026-12-21"), end: day("2027-01-08") },
    ],
  }),
  // Name, e-mail address and SAFE-ID; invited through the ERV, the reminder was refused. No answer.
  guest({
    id: "d",
    name: "Person D mit einem sehr langen Namen, der über mehr als eine Zeile reicht, weil er so lang ist",
    email: "person.d@example.com",
    safeId: SAFE_ID_D,
    messages: [
      message("invitation", "erv", "2026-09-28T13:06:00Z"),
      message(
        "reminder",
        "erv",
        "2026-10-12T04:00:00Z",
        "failed",
        "https://schemas.service.justiz.de/basisdienst/erv/problems/payload-invalid#/attachments/0",
      ),
    ],
  }),
  // Only a name; invited outside the app. No answer.
  guest({
    id: "e",
    name: "Person E",
    messages: [message("invitation", "manual", "2026-09-28T14:00:00Z")],
  }),
  // Answered after the reminder, once s1 was ruled out: no answer for it.
  guest({
    id: "f",
    name: "Person F",
    email: "person.f@example.com",
    answeredAt: at("2026-10-12T11:45:00Z"),
    messages: [
      message("invitation", "email", "2026-09-28T13:05:00Z"),
      message("reminder", "email", "2026-10-12T04:00:00Z"),
    ],
  }),
  // The ERV has not replied yet.
  guest({
    id: "g",
    name: "Person G",
    safeId: SAFE_ID_G,
    messages: [message("invitation", "erv", "2026-10-20T12:28:00Z", "pending")],
  }),
  // Listed, but never invited.
  guest({ id: "h", name: "Person H", email: "person.h@example.com" }),
  // The ERV never replied to the first invitation, and refused the second for a reason the app
  // has no name for.
  guest({
    id: "i",
    name: "Person I",
    safeId: SAFE_ID_I,
    messages: [
      message("invitation", "erv", "2026-09-28T13:06:00Z", "pending"),
      message(
        "invitation",
        "erv",
        "2026-10-01T09:00:00Z",
        "failed",
        "https://example.com/problems/other",
      ),
    ],
  }),
  // Guests who answered through the general link.
  guest({
    id: "j",
    name: "Guest J",
    viaGeneralLink: true,
    answeredAt: at("2026-10-06T18:22:00Z"),
  }),
  guest({
    id: "k",
    name: "Guest K (Kanzlei Ä & Ö)",
    viaGeneralLink: true,
    answeredAt: at("2026-10-07T06:59:00Z"),
    absences: [{ start: day("2026-10-28"), end: day("2026-10-30") }],
  }),
];

const name = (id: string) => {
  const found = guests.find((candidate) => candidate.id === id)!;
  return found.name ?? found.email ?? found.safeId ?? "";
};
const yes = (participantId: string, ...windows: TimeRange[]): SlotResponse => ({
  participantId,
  name: name(participantId),
  available: true,
  windows,
});
const no = (participantId: string): SlotResponse => ({
  participantId,
  name: name(participantId),
  available: false,
  windows: [],
});
const whole = (slot: Slot): TimeRange => ({ start: slot.start, end: slot.end });
const [s1, s2, s3, s4, s5, s6] = slots as [Slot, Slot, Slot, Slot, Slot, Slot];

const responses: Record<string, SlotResponse[]> = {
  s1: [yes("a", whole(s1)), yes("b", whole(s1)), no("c"), yes("j", whole(s1)), no("k")],
  s2: [
    yes("a", whole(s2)),
    yes("b", range("2026-10-27T08:30:00Z", "2026-10-27T11:00:00Z")),
    yes("c", range("2026-10-27T09:00:00Z", "2026-10-27T10:30:00Z")),
    yes("f", whole(s2)),
    yes("j", whole(s2)),
    yes("k", whole(s2)),
  ],
  s3: [yes("a", whole(s3)), no("b"), no("c"), no("f"), no("j"), no("k")],
  s4: [
    yes("a", whole(s4)),
    yes(
      "b",
      range("2026-10-29T08:00:00Z", "2026-10-29T08:45:00Z"),
      range("2026-10-29T09:30:00Z", "2026-10-29T10:30:00Z"),
    ),
    no("c"),
    yes("f", whole(s4)),
    no("j"),
    no("k"),
  ],
  s5: [yes("a", whole(s5)), yes("b", whole(s5)), no("c"), no("f"), yes("j", whole(s5)), no("k")],
  s6: [yes("a", whole(s6)), no("b"), no("c"), yes("f", whole(s6)), no("j"), yes("k", whole(s6))],
};

export const complexSummary: TerminanfrageSummary = {
  aktenzeichen: "12 C 345/26 (Ü)",
  court: "Court X, Zweigstelle für Familien-, Betreuungs- und Nachlasssachen am Standort Y",
  judge: "Judge A",
  createdAt: at("2026-09-28T12:58:00Z"),
  status: "confirmed",
  responseDeadline: day("2026-10-12"),
  minDurationMinutes: 90,
  confirmed,
  slots: slots.map((slot) => toAnsweredSlot(slot, responses[slot.id] ?? [], 90)),
  guests,
};

// The status the overview gives the fixture at `fixtureNow`.
export const complexSummaryStatus = "Bestätigter Termin";
