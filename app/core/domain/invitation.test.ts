import { describe, expect, it } from "vitest";

import { emailOfInvitedGuest, ERV_REPLY_TIMEOUT_MS, invitationState } from "./invitation.ts";

const at = new Date("2026-11-25T10:00:00Z");
const after = (ms: number) => new Date(at.getTime() + ms);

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
