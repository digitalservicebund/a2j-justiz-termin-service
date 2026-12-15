import { describe, expect, it } from "vitest";

import {
  emailOfInvitedGuest,
  ERV_REPLY_TIMEOUT_MS,
  invitationState,
  invitationSummary,
} from "./invitation.ts";

const at = Temporal.Instant.from("2026-11-25T10:00:00Z");
const after = (ms: number) => at.add({ milliseconds: ms });

describe("invitationState", () => {
  it("keeps a sent or failed invitation as it is", () => {
    expect(invitationState({ status: "sent", at }, after(ERV_REPLY_TIMEOUT_MS * 10))).toBe("sent");
    expect(invitationState({ status: "failed", at }, at)).toBe("failed");
  });

  it("is pending while the ERV may still reply", () => {
    expect(invitationState({ status: "pending", at }, at)).toBe("pending");
    expect(invitationState({ status: "pending", at }, after(ERV_REPLY_TIMEOUT_MS))).toBe("pending");
  });

  it("counts as not delivered once the ERV took too long to reply", () => {
    expect(invitationState({ status: "pending", at }, after(ERV_REPLY_TIMEOUT_MS + 1))).toBe(
      "failed",
    );
  });
});

const sent = (channel: string) => ({ channel, status: "sent" as const });

describe("emailOfInvitedGuest", () => {
  it("is the address of a guest the app invited by e-mail", () => {
    expect(
      emailOfInvitedGuest({ email: "person.a@example.com", invitations: [sent("email")] }),
    ).toBe("person.a@example.com");
    // Also when the judge invited them another way as well.
    expect(
      emailOfInvitedGuest({
        email: "person.a@example.com",
        invitations: [sent("manual"), sent("email")],
      }),
    ).toBe("person.a@example.com");
  });

  it("leaves out guests invited through the ERV or outside the app, and those never invited", () => {
    for (const invitations of [[sent("erv")], [sent("manual")], []]) {
      expect(emailOfInvitedGuest({ email: "person.a@example.com", invitations })).toBeUndefined();
    }
  });

  it("leaves out a guest without an address", () => {
    expect(emailOfInvitedGuest({ email: null, invitations: [sent("email")] })).toBeUndefined();
  });

  it("leaves out an e-mail invitation that did not go out", () => {
    expect(
      emailOfInvitedGuest({
        email: "person.a@example.com",
        invitations: [{ channel: "email", status: "failed" }],
      }),
    ).toBeUndefined();
  });
});

const guest = (
  name: string | null,
  invitations: Array<{ channel: string; status: "pending" | "sent" | "failed" }>,
) => ({
  name,
  email: "person.a@example.com",
  safeId: null,
  invitations: invitations.map((invitation) => ({ ...invitation, at })),
});

describe("invitationSummary", () => {
  it("counts the guests invited by e-mail and through the ERV, pending ones included", () => {
    expect(
      invitationSummary(
        [
          guest("Person A", [{ channel: "email", status: "sent" }]),
          guest("Person B", [
            { channel: "erv", status: "pending" },
            { channel: "email", status: "sent" },
          ]),
          guest("Person C", [{ channel: "erv", status: "sent" }]),
          guest("Person D", []),
        ],
        at,
      ),
    ).toEqual({ email: 2, erv: 2, notSent: [] });
  });

  it("names the guests whose newest invitation of a channel failed", () => {
    expect(
      invitationSummary(
        [
          guest("Person A", [{ channel: "email", status: "failed" }]),
          // Sent again successfully after a failure.
          guest("Person B", [
            { channel: "email", status: "sent" },
            { channel: "email", status: "failed" },
          ]),
          guest(null, [{ channel: "erv", status: "failed" }]),
        ],
        at,
      ),
    ).toEqual({ email: 1, erv: 0, notSent: ["Person A", "person.a@example.com"] });
  });

  it("counts an ERV invitation without a reply in time as not sent", () => {
    expect(
      invitationSummary(
        [guest("Person A", [{ channel: "erv", status: "pending" }])],
        after(ERV_REPLY_TIMEOUT_MS + 1),
      ),
    ).toEqual({ email: 0, erv: 0, notSent: ["Person A"] });
  });

  it("ignores invitations recorded by hand", () => {
    expect(
      invitationSummary([guest("Person A", [{ channel: "manual", status: "sent" }])], at),
    ).toEqual({ email: 0, erv: 0, notSent: [] });
  });
});
