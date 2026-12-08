import { describe, expect, it } from "vitest";

import { invitationLabel, parseResendIntent, resendIntent } from "./invitation";

describe("parseResendIntent", () => {
  it("reads back the channel and the guest of every resend button", () => {
    for (const channel of ["email", "erv"] as const) {
      expect(parseResendIntent(resendIntent(channel, "p-1"))).toEqual({
        channel,
        participantId: "p-1",
      });
    }
  });

  it("rejects anything else, including the manual invitations the app no longer records", () => {
    for (const intent of [
      null,
      "",
      "resend-email:",
      "resend-fax:p-1",
      "resend-manual:p-1",
      "invite-email:p-1",
      "delete-person:p-1",
    ]) {
      expect(parseResendIntent(intent)).toBeUndefined();
    }
    expect(parseResendIntent(new File([], "f"))).toBeUndefined();
  });
});

describe("invitationLabel", () => {
  it("says how an invitation went out", () => {
    expect(invitationLabel("email", "sent")).toBe("Per E-Mail eingeladen");
    expect(invitationLabel("erv", "sent")).toBe("Per ERV eingeladen");
    expect(invitationLabel("manual", "sent")).toBe("Manuell eingeladen");
    expect(invitationLabel("erv", "pending")).toBe("Per ERV: wird gesendet");
  });

  it("says by which channel an invitation failed", () => {
    expect(invitationLabel("email", "failed")).toBe("Per E-Mail: nicht gesendet");
    expect(invitationLabel("erv", "failed")).toBe("Per ERV: nicht zugestellt");
  });
});
