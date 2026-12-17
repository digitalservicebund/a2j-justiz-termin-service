// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import {
  listInvitees,
  recordInvitation,
  settleErvInvitation,
  type Invitee,
} from "~/adapters/appointments/invitations.server";
import { sendInvitationEmail } from "~/lib/email/send-invitation-email";
import { sendErvInvitation } from "~/lib/erv/send-erv-invitation";
import { log, logAudit } from "~/lib/infra/logging";

import { inviteAllGuests } from "./invite.server";

vi.mock("~/adapters/appointments/invitations.server", () => ({
  listGuests: vi.fn(),
  listInvitees: vi.fn(),
  findInvitee: vi.fn(),
  recordInvitation: vi.fn(),
  settleErvInvitation: vi.fn(),
}));
vi.mock("~/lib/email/send-invitation-email", () => ({ sendInvitationEmail: vi.fn() }));
vi.mock("~/lib/erv/send-erv-invitation", () => ({ sendErvInvitation: vi.fn() }));
vi.mock("~/lib/infra/logging", async () => (await import("~tests/logging")).loggingMock());
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const SAFE_ID = "DE.Example.00000000-0000-4000-8000-000000000001.0001";

const termin = {
  token: "tok",
  aktenzeichen: "574 C 65412/26",
  courtCode: null,
  responseDeadline: Temporal.PlainDate.from("2099-01-02"),
  slots: [],
};

const emailOnly: Invitee = {
  ...termin,
  id: "p1",
  name: "Person A",
  email: "person.a@example.com",
  safeId: null,
  token: "tok-p1",
};
const ervOnly: Invitee = {
  ...termin,
  id: "p2",
  name: "Person B",
  email: null,
  safeId: SAFE_ID,
  token: "tok-p2",
};
const both: Invitee = {
  ...termin,
  id: "p3",
  name: "Person C",
  email: "person.c@example.com",
  safeId: SAFE_ID,
  token: "tok-p3",
};
const neither: Invitee = { ...termin, id: "p4", name: "Guest D", email: null, safeId: null };

const recorded = () =>
  vi.mocked(recordInvitation).mock.calls.map(([, , , participantId, invitation]) => ({
    participantId,
    ...invitation,
  }));

describe("inviteAllGuests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listInvitees).mockResolvedValue([emailOnly, ervOnly, both, neither]);
    vi.mocked(recordInvitation).mockResolvedValue(true);
    vi.mocked(sendInvitationEmail).mockResolvedValue(true);
    vi.mocked(sendErvInvitation).mockResolvedValue(true);
  });

  it("mails every address and hands every SAFE-ID to the ERV, and skips guests with neither", async () => {
    await inviteAllGuests("1", "a1");

    expect(listInvitees).toHaveBeenCalledWith({ db: true }, "1", "a1");
    expect(
      vi.mocked(sendInvitationEmail).mock.calls.map(([mail]) => [mail.to, mail.token]),
    ).toEqual([
      ["person.a@example.com", "tok-p1"],
      ["person.c@example.com", "tok-p3"],
    ]);
    expect(
      vi.mocked(sendErvInvitation).mock.calls.map(([erv]) => [erv.participantId, erv.token]),
    ).toEqual([
      ["p2", "tok-p2"],
      ["p3", "tok-p3"],
    ]);
    expect(recorded()).toEqual(
      expect.arrayContaining([
        { participantId: "p1", channel: "email", sent: true, messageId: expect.any(String) },
        { participantId: "p3", channel: "email", sent: true, messageId: expect.any(String) },
        { participantId: "p2", channel: "erv", correlationId: expect.any(String) },
        { participantId: "p3", channel: "erv", correlationId: expect.any(String) },
      ]),
    );
    expect(recorded()).toHaveLength(4);
    expect(settleErvInvitation).not.toHaveBeenCalled();
  });

  it("records each e-mail with the id it was sent with, a new one per mail", async () => {
    await inviteAllGuests("1", "a1");

    const sentWith = vi.mocked(sendInvitationEmail).mock.calls.map(([mail]) => mail.messageId);
    const recordedWith = recorded().flatMap((invitation) =>
      invitation.channel === "email" ? [invitation.messageId] : [],
    );
    expect(recordedWith).toEqual(sentWith);
    expect(new Set(sentWith).size).toBe(2);
  });

  it("records an e-mail that fails as failed, logs it by id and still sends the others", async () => {
    vi.mocked(sendInvitationEmail).mockImplementation(async ({ to }) => to !== emailOnly.email);

    await inviteAllGuests("1", "a1");

    expect(recorded()).toEqual(
      expect.arrayContaining([
        { participantId: "p1", channel: "email", sent: false, messageId: expect.any(String) },
        { participantId: "p3", channel: "email", sent: true, messageId: expect.any(String) },
      ]),
    );
    expect(sendErvInvitation).toHaveBeenCalledTimes(2);
    expect(log.warn).toHaveBeenCalledWith(
      { appointmentId: "a1", participantId: "p1", channel: "email" },
      "Invitation not sent",
    );
  });

  it("records the ERV invitations as failed and shown when the ERV cannot be reached, and still mails", async () => {
    vi.mocked(sendErvInvitation).mockResolvedValue(false);

    await inviteAllGuests("1", "a1");

    const correlationIds = vi
      .mocked(sendErvInvitation)
      .mock.calls.map(([erv]) => erv.correlationId);
    expect(vi.mocked(settleErvInvitation).mock.calls).toEqual(
      correlationIds.map((correlationId) => [
        { db: true },
        correlationId,
        { status: "failed", failure: "not handed over" },
        { shown: true },
      ]),
    );
    expect(sendInvitationEmail).toHaveBeenCalledTimes(2);
  });

  it("never throws, and logs what went wrong by id", async () => {
    const error = new Error("database gone");
    vi.mocked(recordInvitation).mockRejectedValueOnce(error);

    await expect(inviteAllGuests("1", "a1")).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalledWith(
      { err: error, appointmentId: "a1" },
      "Invitation not recorded",
    );

    vi.mocked(listInvitees).mockRejectedValue(error);
    await expect(inviteAllGuests("1", "a1")).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalledWith(
      { err: error, appointmentId: "a1" },
      "Guests not invited",
    );
  });

  it("logs no addresses, SAFE-IDs, names or tokens", async () => {
    vi.mocked(sendInvitationEmail).mockResolvedValue(false);
    vi.mocked(sendErvInvitation).mockResolvedValue(false);

    await inviteAllGuests("1", "a1");

    const logged = allLogged(log, logAudit);
    for (const secret of ["person.a@example.com", SAFE_ID, "Person A", "tok-p1"]) {
      expect(logged).not.toContain(secret);
    }
  });

  it("invites no one when the Terminanfrage has no guests to invite", async () => {
    vi.mocked(listInvitees).mockResolvedValue([]);

    await inviteAllGuests("1", "a1");

    expect(sendInvitationEmail).not.toHaveBeenCalled();
    expect(sendErvInvitation).not.toHaveBeenCalled();
  });
});
