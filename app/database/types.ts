import type { Generated } from "kysely";

import type { ReminderChannel } from "../core/domain/deadline-reminder.ts";
import type { InvitationStatus } from "../core/domain/invitation.ts";
import type { UserRole } from "../core/domain/user.ts";

// "draft": user is still working on it
// "open": waiting for other participants to respond
// "confirmed": a given time_slot has been chosen
// Until migration 0026 there was also "cancelled", when no time_slot was possible for all.
export type AppointmentStatus = "draft" | "open" | "confirmed";
// "yes": available in the windows of the response, which lie within the slot
// "no": not available at any time in the slot
type ResponseStatus = "yes" | "no";
type LinkType = "individual" | "universal";

type AppointmentsTable = {
  id: Generated<string>;
  user_id: string; // Foreign key referencing better-auth "user.id"
  aktenzeichen: string;
  status: AppointmentStatus;
  universal_token: string | null;
  // The shortest a proposed time slot may be. Empty until the judge enters it.
  min_duration_minutes: number | null;
  // The code of the court in the XJustiz code list GDS.Gerichte. Older Terminanfragen have none.
  court_code: string | null;
  confirmed_slot_id: string | null;
  // The confirmed window lies within the confirmed slot and may be shorter than it.
  confirmed_start_time: Date | string | null;
  confirmed_end_time: Date | string | null;
  // Raised every time a calendar file is issued for the appointment.
  calendar_sequence: Generated<number>;
  // When the Terminanfrage was found finished: every invited guest answered, or no window is left.
  // Set once, so the judge is told at most once.
  finished_notified_at: Date | string | null;
  // The Rückmeldedatum, a Berlin day "YYYY-MM-DD" (the pool reads date columns as text). The
  // deadline ends at 23:59 Berlin time on that day. Terminanfragen from before it existed, and
  // drafts the judge has not gone on from, have none.
  response_deadline: string | null;
  // Claimed by the daily job (app/jobs/response-deadline.ts): when the guests were reminded on the
  // deadline day, and when the judge's notice that the deadline was reached was handled (whether
  // the judge's setting let it go out or not). Set once each.
  reminder_sent_at: Date | string | null;
  deadline_notified_at: Date | string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
};

type TimeSlotsTable = {
  id: Generated<string>;
  appointment_id: string;
  start_time: Date | string;
  end_time: Date | string | null;
  created_at: Generated<Date>;
};

type ParticipantsTable = {
  id: Generated<string>;
  appointment_id: string;
  // A person has at least one of a name, an e-mail address and a SAFE-ID. Select participantName to
  // read "the name".
  name: string | null;
  email: string | null;
  safe_id: string | null;
  type: LinkType;
  token: string | null;
  last_accessed_at: Date | string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
};

type ParticipantResponsesTable = {
  id: Generated<string>;
  participant_id: string;
  slot_id: string;
  status: ResponseStatus;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
};

type ParticipantResponseWindowsTable = {
  id: Generated<string>;
  response_id: string;
  start_time: Date | string;
  end_time: Date | string;
  created_at: Generated<Date>;
};

// "email": mailed by the app
// "erv": sent through the electronic legal transport to the SAFE-ID
// "manual": the judge invited the person outside the app and recorded it
export type InvitationChannel = "email" | "erv" | "manual";

type ParticipantInvitationsTable = {
  id: Generated<string>;
  participant_id: string;
  channel: InvitationChannel;
  // Only an ERV invitation is pending until the reply of the Basisdienst: ERV Versand arrives.
  status: Generated<InvitationStatus>;
  // Ties an ERV invitation to the reply, and an e-mail to a bounce: the id in its Message-ID.
  // Null for manual invitations and for e-mails sent before bounces were handled.
  correlation_id: string | null;
  // Why it was not delivered: the problem type of the ERV reply, "not sent", or "bounced" for an
  // e-mail that bounced later.
  failure: string | null;
  // When the judge's notice about its failure was handled (migration 0028): when the daily job told
  // the judge or found nothing to tell, or when the page showed a failure as the judge sent it.
  judge_notified_at: Date | string | null;
  created_at: Generated<Date>;
};

// A reminder on the day of the Rückmeldedatum to a guest who had not answered (migration 0026).
type ParticipantReminderTable = {
  id: Generated<string>;
  participant_id: string;
  channel: ReminderChannel;
  // Only an ERV reminder is pending until the reply of the Basisdienst: ERV Versand arrives.
  status: InvitationStatus;
  // Ties an ERV reminder to the reply, and an e-mail to a bounce: the id in its Message-ID. Null
  // for e-mails sent before bounces were handled.
  correlation_id: string | null;
  // Why it was not delivered: the problem type of the ERV reply, "not sent", or "bounced".
  failure: string | null;
  // When the daily job told the judge about its failure, or found nothing to tell (migration 0028).
  judge_notified_at: Date | string | null;
  created_at: Generated<Date>;
};

// An Abwesenheit a guest shared: Berlin calendar days "YYYY-MM-DD" from start to end, both
// included (the pool reads date columns as text). A single day has the same start and end.
type AbsenceTable = {
  id: Generated<string>;
  participant_id: string;
  start_day: string;
  end_day: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
};

// A regular court day of a judge, at most one per weekday. The times are the "Abweichende
// Verhandlungszeiten" of that weekday, both or neither: Berlin wall-clock times without a date,
// which Postgres returns as "HH:MM:SS". Read them with timeFromSql() of time/sql.ts.
type SitzungstagTable = {
  id: Generated<string>;
  user_id: string;
  // ISO weekday, 1 (Monday) to 5 (Friday).
  weekday: number;
  start_time: string | null;
  end_time: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
};

// The settings of a judge. The row is written when the user saves a setting or finishes the setup;
// until then the user has the defaults. It stays when the role richter is taken away. The judge's
// court is on the user (UserTable.court_code).
type RichterTable = {
  user_id: string;
  // Which e-mails the judge gets about answers. Read them with notificationSettings(), which also
  // knows the defaults for judges without a row.
  notify_on_finished: Generated<boolean>;
  notify_on_each_answer: Generated<boolean>;
  notify_on_deadline_reached: Generated<boolean>;
  // Which working day from today on the draft page proposes as the Rückmeldedatum, 1 to 60. Today
  // counts if it is a working day. Read it with responseWorkingDays(), which knows the default for
  // judges without a row.
  response_working_days: Generated<number>;
  // The judge's general Verhandlungszeiten, both or neither, as Berlin wall-clock times like the
  // ones of a Sitzungstag.
  hearing_start_time: string | null;
  hearing_end_time: string | null;
  // When the judge finished the setup (Einrichtung). Null until then.
  setup_completed_at: Date | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
};

// The user's choice for a pilot feature. Without a row the feature's default applies.
type PilotFeatureTable = {
  user_id: string;
  feature: string;
  enabled: boolean;
  created_at: Generated<Date>;
};

type Timestamps = {
  createdAt: Generated<Date>;
  updatedAt: Date;
};

type DefaultTimestamps = {
  createdAt: Generated<Date>;
  updatedAt: Generated<Date>;
};

type UserTable = DefaultTimestamps & {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  roles: UserRole[];
  // The court of a judge, as a code of GDS.Gerichte or F-TEST. A judge has one and only a judge
  // does: a check on the row holds to that (migration 0029). Only administrators change it.
  court_code: string | null;
  // The secret in the URL of the user's calendar feed. The database generates it.
  calendar_token: Generated<string>;
  // Better Auth's two-factor plugin: true once the user confirmed a TOTP code (migration 0032).
  twoFactorEnabled: Generated<boolean | null>;
};

export type Database = {
  user: UserTable;
  session: Timestamps & {
    id: string;
    userId: string;
    token: string;
    expiresAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
    // When this session last proved the second factor of an administrator (ADR 19).
    second_factor_verified_at: Date | null;
  };
  // The TOTP secret of an administrator, from Better Auth's two-factor plugin (migration 0032). The
  // plugin encrypts the secret and the backup codes with BETTER_AUTH_SECRET; the app shows no backup
  // codes. failedVerificationCount and lockedUntil count wrong codes in the administration.
  twoFactor: {
    id: string;
    secret: string;
    backupCodes: string;
    userId: string;
    verified: Generated<boolean | null>;
    failedVerificationCount: Generated<number | null>;
    lockedUntil: Date | null;
  };
  account: Timestamps & {
    id: string;
    userId: string;
    accountId: string;
    providerId: string;
    accessToken: string | null;
    refreshToken: string | null;
    idToken: string | null;
    accessTokenExpiresAt: Date | null;
    refreshTokenExpiresAt: Date | null;
    scope: string | null;
    password: string | null;
  };
  verification: DefaultTimestamps & {
    id: string;
    identifier: string;
    value: string;
    expiresAt: Date;
  };
  // Better Auth's rate-limit counters per IP address and path (migration 0030).
  rateLimit: {
    id: string;
    key: string;
    count: number;
    lastRequest: string;
  };
  // Magic links per e-mail address within the current window, keyed by an HMAC of the address.
  magic_link_throttle: {
    key: string;
    count: number;
    window_start: Date;
  };
  allowed_domain: {
    domain: string;
    // The court that users who sign up through the domain get. Domains from before courts had none.
    court_code: string | null;
    created_at: Generated<Date>;
  };
  appointment: AppointmentsTable;
  time_slot: TimeSlotsTable;
  participant: ParticipantsTable;
  participant_response: ParticipantResponsesTable;
  participant_response_window: ParticipantResponseWindowsTable;
  participant_invitation: ParticipantInvitationsTable;
  participant_reminder: ParticipantReminderTable;
  absence: AbsenceTable;
  sitzungstag: SitzungstagTable;
  richter: RichterTable;
  pilot_feature: PilotFeatureTable;
};
