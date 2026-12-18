import { describe, expect, it } from "vitest";

import { toAnsweredSlot, type SlotResponse } from "./availability.ts";
import { ERV_REPLY_TIMEOUT_MS } from "./invitation.ts";
import {
  allListedAnswered,
  answerText,
  confirmedIn,
  failureText,
  guestLabel,
  messageResult,
  messageTitle,
  type SummaryGuest,
  type SummaryMessage,
} from "./terminanfrage-summary.ts";

const at = (iso: string) => Temporal.Instant.from(iso);
const now = at("2026-10-20T12:30:00Z");

const guest = (fields: Partial<SummaryGuest> = {}): SummaryGuest => ({
  id: "p1",
  name: "Person A",
  email: null,
  safeId: null,
  viaGeneralLink: false,
  answeredAt: null,
  messages: [],
  absences: [],
  ...fields,
});

const message = (fields: Partial<SummaryMessage> = {}): SummaryMessage => ({
  kind: "invitation",
  channel: "email",
  at: at("2026-10-01T08:00:00Z"),
  status: "sent",
  failure: null,
  ...fields,
});

describe("failureText", () => {
  it.each([
    ["bounced", "als unzustellbar zurückgekommen"],
    ["not sent", "konnte nicht versendet werden"],
    [
      "https://schemas.service.justiz.de/basisdienst/erv/problems/receiver-unknown",
      "SAFE-ID im ERV unbekannt",
    ],
    [
      "https://schemas.service.justiz.de/basisdienst/erv/problems/payload-invalid#/attachments/0",
      "vom ERV als ungültig abgelehnt",
    ],
    ["https://example.com/problems/other", "vom ERV abgelehnt"],
    [null, "keine Antwort des ERV"],
  ])("names %j as %j", (failure, text) => {
    expect(failureText(failure)).toBe(text);
  });
});

describe("messageResult", () => {
  it("says what became of a message", () => {
    expect(messageResult(message(), now)).toBe("versendet");
    expect(messageResult(message({ channel: "manual" }), now)).toBe(
      "von der Richterin oder dem Richter vermerkt",
    );
    expect(messageResult(message({ status: "failed", failure: "bounced" }), now)).toBe(
      "nicht zugestellt: als unzustellbar zurückgekommen",
    );
  });

  it("waits for the ERV only as long as the app does", () => {
    const pending = (ago: number) =>
      message({
        channel: "erv",
        status: "pending",
        at: now.subtract({ milliseconds: ago }),
      });

    expect(messageResult(pending(ERV_REPLY_TIMEOUT_MS - 1000), now)).toBe(
      "Antwort des ERV ausstehend",
    );
    expect(messageResult(pending(ERV_REPLY_TIMEOUT_MS + 1000), now)).toBe(
      "nicht zugestellt: keine Antwort des ERV",
    );
  });
});

describe("messageTitle", () => {
  it("names the kind and the channel", () => {
    expect(messageTitle(message())).toBe("Einladung per E-Mail");
    expect(messageTitle(message({ kind: "reminder", channel: "erv" }))).toBe(
      "Erinnerung über das ERV",
    );
    expect(messageTitle(message({ channel: "manual" }))).toBe("Einladung außerhalb der Anwendung");
  });
});

describe("guestLabel", () => {
  it("names a guest by name, else e-mail address, else SAFE-ID", () => {
    expect(guestLabel(guest({ email: "person.a@example.com" }))).toBe("Person A");
    expect(guestLabel(guest({ name: null, email: "person.b@example.com", safeId: "DE.X" }))).toBe(
      "person.b@example.com",
    );
    expect(guestLabel(guest({ name: null, safeId: "DE.X" }))).toBe("DE.X");
  });
});

describe("answerText", () => {
  // 09:00 to 12:00 in Berlin.
  const slot = { id: "s1", start: at("2026-10-26T08:00:00Z"), end: at("2026-10-26T11:00:00Z") };
  const answered = (response: Omit<SlotResponse, "participantId" | "name"> | null) =>
    toAnsweredSlot(slot, response ? [{ participantId: "p1", name: "Person A", ...response }] : []);

  it("says Ja for the whole slot and names the windows of part of it", () => {
    expect(
      answerText(
        answered({ available: true, windows: [{ start: slot.start, end: slot.end }] }),
        guest(),
      ),
    ).toBe("Ja");
    expect(
      answerText(
        answered({
          available: true,
          windows: [
            { start: at("2026-10-26T08:00:00Z"), end: at("2026-10-26T08:45:00Z") },
            { start: at("2026-10-26T09:30:00Z"), end: at("2026-10-26T11:00:00Z") },
          ],
        }),
        guest(),
      ),
    ).toBe("Ja, nur 09:00 bis 09:45 Uhr und 10:30 bis 12:00 Uhr");
    expect(answerText(answered({ available: false, windows: [] }), guest())).toBe("Nein");
  });

  it("tells a guest who did not answer from one who could not choose the slot", () => {
    expect(answerText(answered(null), guest())).toBe("keine Rückmeldung");
    expect(answerText(answered(null), guest({ answeredAt: at("2026-10-01T08:00:00Z") }))).toBe(
      "keine Angabe (beim Antworten ausgeschlossen)",
    );
  });
});

describe("confirmedIn", () => {
  const slot = { start: at("2026-10-27T08:00:00Z"), end: at("2026-10-27T12:00:00Z") };

  it("finds the Termin only in the slot it lies in", () => {
    const termin = { start: at("2026-10-27T09:00:00Z"), end: at("2026-10-27T10:30:00Z") };
    expect(confirmedIn(slot, termin)).toEqual(termin);
    expect(
      confirmedIn(slot, { start: at("2026-10-28T09:00:00Z"), end: at("2026-10-28T10:00:00Z") }),
    ).toBeNull();
    expect(confirmedIn(slot, null)).toBeNull();
  });
});

describe("allListedAnswered", () => {
  const answeredAt = at("2026-10-01T08:00:00Z");

  it("waits for the listed guests, not for those of the general link", () => {
    expect(allListedAnswered([guest({ answeredAt }), guest({ viaGeneralLink: true })])).toBe(true);
    expect(allListedAnswered([guest({ answeredAt }), guest()])).toBe(false);
  });

  it("is false without listed guests", () => {
    expect(allListedAnswered([])).toBe(false);
    expect(allListedAnswered([guest({ viaGeneralLink: true, answeredAt })])).toBe(false);
  });
});
