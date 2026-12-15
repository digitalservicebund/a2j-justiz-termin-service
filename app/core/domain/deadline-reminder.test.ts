import { describe, expect, it } from "vitest";

import {
  isReminderDay,
  judgeGetsDeadlineNotice,
  reminderChannels,
  type GuestToRemind,
} from "./deadline-reminder.ts";

const deadline = Temporal.PlainDate.from("2026-11-30");
// 23:00 UTC on the 29th is already the 30th in Berlin (UTC+1 in November).
const deadlineDayEarly = Temporal.Instant.from("2026-11-29T23:30:00Z");
const dayBefore = Temporal.Instant.from("2026-11-27T09:00:00Z");

const guest = (overrides: Partial<GuestToRemind> = {}): GuestToRemind => ({
  email: "guest.a@example.com",
  safeId: "DE.Example.00000000-0000-4000-8000-000000000001.0001",
  answered: false,
  invitations: [],
  ...overrides,
});

describe("isReminderDay", () => {
  it("is the deadline day in Berlin, also just after midnight when UTC is still the day before", () => {
    expect(isReminderDay(deadline, deadlineDayEarly)).toBe(true);
    expect(isReminderDay(deadline, Temporal.Instant.from("2026-11-30T22:59:00Z"))).toBe(true);
  });

  it("is not the day before or after", () => {
    expect(isReminderDay(deadline, Temporal.Instant.from("2026-11-29T22:59:00Z"))).toBe(false);
    expect(isReminderDay(deadline, Temporal.Instant.from("2026-11-30T23:00:00Z"))).toBe(false);
  });
});

describe("reminderChannels", () => {
  it("reminds on each channel an invitation reached the guest before the deadline day", () => {
    expect(
      reminderChannels(
        guest({
          invitations: [
            { channel: "email", status: "sent", at: dayBefore },
            { channel: "erv", status: "sent", at: dayBefore },
          ],
        }),
        deadline,
      ),
    ).toEqual(["email", "erv"]);
  });

  it("reminds only on the channel that reached the guest", () => {
    expect(
      reminderChannels(
        guest({ invitations: [{ channel: "erv", status: "sent", at: dayBefore }] }),
        deadline,
      ),
    ).toEqual(["erv"]);
  });

  it("does not remind a guest who answered", () => {
    expect(
      reminderChannels(
        guest({
          answered: true,
          invitations: [{ channel: "email", status: "sent", at: dayBefore }],
        }),
        deadline,
      ),
    ).toEqual([]);
  });

  it("does not remind on a channel whose invitations failed or are still pending", () => {
    expect(
      reminderChannels(
        guest({
          invitations: [
            { channel: "email", status: "failed", at: dayBefore },
            { channel: "erv", status: "pending", at: dayBefore },
          ],
        }),
        deadline,
      ),
    ).toEqual([]);
  });

  it("does not remind a guest invited only on the deadline day", () => {
    expect(
      reminderChannels(
        guest({ invitations: [{ channel: "email", status: "sent", at: deadlineDayEarly }] }),
        deadline,
      ),
    ).toEqual([]);
  });

  it("reminds a guest invited before the deadline day and again on it", () => {
    expect(
      reminderChannels(
        guest({
          invitations: [
            { channel: "email", status: "sent", at: deadlineDayEarly },
            { channel: "email", status: "sent", at: dayBefore },
          ],
        }),
        deadline,
      ),
    ).toEqual(["email"]);
  });

  it("does not remind outside the app or without the contact the channel needs", () => {
    expect(
      reminderChannels(
        guest({
          email: null,
          invitations: [
            { channel: "manual", status: "sent", at: dayBefore },
            { channel: "email", status: "sent", at: dayBefore },
          ],
        }),
        deadline,
      ),
    ).toEqual([]);
  });
});

describe("judgeGetsDeadlineNotice", () => {
  it("tells the judge when the setting is on and a guest has not answered", () => {
    expect(judgeGetsDeadlineNotice({ notifyOnDeadlineReached: true, waitingFor: 1 })).toBe(true);
  });

  it("does not tell the judge who switched it off", () => {
    expect(judgeGetsDeadlineNotice({ notifyOnDeadlineReached: false, waitingFor: 2 })).toBe(false);
  });

  it("does not tell the judge when nobody is left to wait for", () => {
    expect(judgeGetsDeadlineNotice({ notifyOnDeadlineReached: true, waitingFor: 0 })).toBe(false);
  });
});
