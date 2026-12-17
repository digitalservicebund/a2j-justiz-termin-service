import { describe, expect, it } from "vitest";

import { deliveryFailures, type GuestMessages, type SentMessage } from "./delivery-failure.ts";

// 06:00 on 2026-12-16 in Berlin, the time of the daily job.
const now = Temporal.Instant.from("2026-12-16T05:00:00Z");
const lastWeek = Temporal.Instant.from("2026-12-09T10:00:00Z");
const yesterday = Temporal.Instant.from("2026-12-15T10:00:00Z");

const message = (overrides: Partial<SentMessage> = {}): SentMessage => ({
  kind: "invitation",
  id: "i1",
  channel: "email",
  status: "failed",
  at: lastWeek,
  handled: false,
  ...overrides,
});

const guest = (overrides: Partial<GuestMessages> = {}): GuestMessages => ({
  id: "p1",
  name: "Person A",
  email: "person.a@example.com",
  safeId: null,
  answered: false,
  messages: [message()],
  ...overrides,
});

describe("deliveryFailures", () => {
  it("tells the judge about an invitation that failed and handles it", () => {
    expect(deliveryFailures([guest()], true, now)).toEqual({
      tell: [
        {
          guestId: "p1",
          guest: "Person A",
          kind: "invitation",
          channel: "email",
          message: { kind: "invitation", id: "i1" },
        },
      ],
      handled: [{ kind: "invitation", id: "i1" }],
    });
  });

  it("tells about a reminder that failed, through the ERV", () => {
    const { tell } = deliveryFailures(
      [
        guest({
          safeId: "DE.Example.1",
          messages: [
            message({ channel: "erv", status: "sent" }),
            message({ kind: "reminder", id: "r1", channel: "erv", at: yesterday }),
          ],
        }),
      ],
      true,
      now,
    );

    expect(tell).toEqual([
      expect.objectContaining({
        kind: "reminder",
        channel: "erv",
        message: { kind: "reminder", id: "r1" },
      }),
    ]);
  });

  it("counts an ERV message the ERV did not answer in time as failed, but not one still on its way", () => {
    const stale = message({ channel: "erv", status: "pending", at: yesterday });
    const fresh = message({ channel: "erv", status: "pending", at: now.subtract({ minutes: 1 }) });

    expect(deliveryFailures([guest({ messages: [stale] })], true, now).tell).toHaveLength(1);
    expect(deliveryFailures([guest({ messages: [fresh] })], true, now)).toEqual({
      tell: [],
      handled: [],
    });
  });

  it("ignores messages that went out and failures handled before", () => {
    expect(
      deliveryFailures(
        [guest({ messages: [message({ status: "sent" }), message({ id: "i2", handled: true })] })],
        true,
        now,
      ),
    ).toEqual({ tell: [], handled: [] });
  });

  it("handles every failure of a Terminanfrage that is no longer open without telling", () => {
    expect(deliveryFailures([guest()], false, now)).toEqual({
      tell: [],
      handled: [{ kind: "invitation", id: "i1" }],
    });
  });

  it("handles the failures of a guest who answered without telling", () => {
    expect(deliveryFailures([guest({ answered: true })], true, now)).toEqual({
      tell: [],
      handled: [{ kind: "invitation", id: "i1" }],
    });
  });

  it("handles a failure without telling once a newer message on its channel went out or is on its way", () => {
    for (const status of ["sent", "pending"] as const) {
      const resent = message({ id: "i2", status, at: now.subtract({ minutes: 1 }) });

      expect(deliveryFailures([guest({ messages: [message(), resent] })], true, now)).toEqual({
        tell: [],
        handled: [{ kind: "invitation", id: "i1" }],
      });
    }
  });

  it("tells once about the newest of several failures on a channel and handles them all", () => {
    const again = message({ id: "i2", at: yesterday });

    expect(deliveryFailures([guest({ messages: [again, message()] })], true, now)).toEqual({
      tell: [expect.objectContaining({ message: { kind: "invitation", id: "i2" } })],
      handled: [
        { kind: "invitation", id: "i2" },
        { kind: "invitation", id: "i1" },
      ],
    });
  });

  it("does not tell again when the newest failure was told before", () => {
    const told = message({ id: "i2", at: yesterday, handled: true });

    expect(deliveryFailures([guest({ messages: [told, message()] })], true, now)).toEqual({
      tell: [],
      handled: [{ kind: "invitation", id: "i1" }],
    });
  });

  it("names a guest without a name by the contact of the channel that failed", () => {
    const both = guest({
      name: null,
      safeId: "DE.Example.1",
      messages: [message(), message({ id: "i2", channel: "erv" })],
    });

    expect(deliveryFailures([both], true, now).tell.map(({ guest }) => guest)).toEqual([
      "person.a@example.com",
      "DE.Example.1",
    ]);
  });

  it("tells about each channel and each guest, in order", () => {
    const both = guest({
      name: null,
      email: "person.b@example.com",
      safeId: "DE.Example.2",
      messages: [message({ id: "i2" }), message({ id: "i3", channel: "erv" })],
    });
    const bySafeId = guest({
      name: null,
      email: null,
      safeId: "DE.Example.3",
      messages: [message({ id: "i4", channel: "erv" })],
    });

    expect(
      deliveryFailures([guest(), both, bySafeId], true, now).tell.map(({ guest, channel }) => [
        guest,
        channel,
      ]),
    ).toEqual([
      ["Person A", "email"],
      ["person.b@example.com", "email"],
      ["DE.Example.2", "erv"],
      ["DE.Example.3", "erv"],
    ]);
  });

  it("never tells about invitations recorded as made outside the app", () => {
    expect(
      deliveryFailures([guest({ messages: [message({ channel: "manual" })] })], true, now).tell,
    ).toEqual([]);
  });
});
