// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { trackAudit } from "./audit-events.server.ts";
import { track } from "./track.server.ts";

vi.mock("./track.server.ts", () => ({ track: vi.fn() }));

beforeEach(() => {
  vi.mocked(track).mockClear();
});

describe("trackAudit", () => {
  it("sends the event under its name in the audit log", () => {
    trackAudit("appointment.published", { actorId: "j1", appointmentId: "a1" });
    expect(track).toHaveBeenCalledWith("appointment.published", {});
  });

  it("sends the fields on the list and leaves out the ids", () => {
    trackAudit("participant.invited", {
      actorId: "j1",
      appointmentId: "a1",
      participantId: "p1",
      channel: "email",
      status: "sent",
    });
    expect(track).toHaveBeenCalledWith("participant.invited", { channel: "email", status: "sent" });
  });

  it("leaves out the domain and the court", () => {
    trackAudit("allowed-domain.added", { actorId: "a1", domain: "example.com", courtCode: "X1" });
    expect(track).toHaveBeenCalledWith("allowed-domain.added", {});
  });

  it("sends false and zero", () => {
    trackAudit("notification-setting.changed", {
      actorId: "j1",
      setting: "on-finished",
      previous: true,
      enabled: false,
    });
    expect(track).toHaveBeenCalledWith("notification-setting.changed", {
      setting: "on-finished",
      enabled: false,
    });
  });

  it("leaves out a listed field that the event does not have", () => {
    trackAudit("user.created", { actorId: "a1", userId: "u1" });
    expect(track).toHaveBeenCalledWith("user.created", {});
  });

  it("sends a known reason of a failed sign-in", () => {
    trackAudit("auth.sign-in-failed", { actorId: "anonymous", reason: "INVALID_TOKEN" });
    expect(track).toHaveBeenCalledWith("auth.sign-in-failed", { reason: "INVALID_TOKEN" });
  });

  it("does not send an unknown reason, which can come from the visitor", () => {
    trackAudit("auth.sign-in-failed", { actorId: "anonymous", reason: "PersonA" });
    expect(track).toHaveBeenCalledWith("auth.sign-in-failed", { reason: "other" });
  });
});
