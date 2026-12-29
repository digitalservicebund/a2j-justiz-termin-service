import type { AuditEvent, AuditFields } from "../infra/logging.ts";
import { type EventProperties, track } from "./track.server.ts";

// Every audit event also goes to PostHog, under the same name. The audit log holds ids, domains and
// court codes, which PostHog must never see, so only the fields listed here are sent. Only add
// counts, flags and fixed words. TypeScript asks for an entry for every new audit event.
const SENT_FIELDS: Record<AuditEvent, readonly string[]> = {
  "auth.magic-link-sent": ["variant"], // "login" or "signup"
  "auth.magic-link-refused": [],
  "auth.magic-link-throttled": ["limit"], // "email" or "ip"
  "auth.signed-in": [],
  "auth.sign-in-failed": ["reason"], // see SIGN_IN_ERRORS
  "auth.signed-out": [],
  "auth.access-denied": ["requiredRole"],
  "auth.second-factor-enrolled": [],
  "auth.second-factor-verified": [],
  "auth.second-factor-failed": ["reason"], // "invalid" or "locked"
  "auth.second-factor-reset": ["reason"], // "admin", "role-removed" or "cli"
  "appointment.created": [],
  "appointment.published": [],
  "appointment.confirmed": [],
  "participant.removed": [],
  "participant.invited": ["channel", "status"],
  "participant.invitation-pdf-created": [],
  "participant.answered": [],
  "email.sent": ["kind", "status"],
  "email.bounced": [],
  "erv.sent": ["kind", "status"],
  "absence.added": [],
  "absence.changed": [],
  "absence.deleted": [],
  "user.created": ["selfSignup"],
  "user.updated": [],
  "user.deleted": [],
  "user.court-changed": [],
  "allowed-domain.added": [],
  "allowed-domain.court-changed": [],
  "allowed-domain.removed": [],
  "notification-setting.changed": ["setting", "enabled"],
  "response-working-days.changed": ["days"],
  "setup.completed": [],
};

// The error codes of Better Auth's magic link. The reason comes from a URL that the visitor can
// change, so anything else is sent as "other".
const SIGN_IN_ERRORS = new Set<unknown>([
  "INVALID_TOKEN",
  "failed_to_create_session",
  "failed_to_create_user",
  "new_user_signup_disabled",
  "user_not_found",
  "unknown",
]);

// Registered with onAudit() in app/app.ts and scripts/daily.ts.
export function trackAudit(event: AuditEvent, fields: AuditFields): void {
  const properties: EventProperties = {};
  for (const name of SENT_FIELDS[event]) {
    const value = fields[name];
    if (value !== undefined) {
      properties[name] = value;
    }
  }

  if (event === "auth.sign-in-failed" && !SIGN_IN_ERRORS.has(properties.reason)) {
    properties.reason = "other";
  }

  track(event, properties);
}
