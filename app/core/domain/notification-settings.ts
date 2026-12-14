// Which e-mails a judge gets about the answers to their Terminanfragen. The settings are read when
// an e-mail would go out, so a change also applies to Terminanfragen that are already running.

export type NotificationSettings = {
  // An e-mail when a Terminanfrage is finished: every invited guest answered, or no window is left.
  onFinished: boolean;
  // An e-mail for every answer, except the one that finished the Terminanfrage.
  onEachAnswer: boolean;
  // An e-mail on the day after the Rückmeldedatum, if guests have still not answered (see
  // lib/deadline/deadline-mails.ts).
  onDeadlineReached: boolean;
};

export type NotificationSetting = keyof NotificationSettings;

// The settings of a judge who has not chosen. The columns of the richter table have the same
// defaults (migrations 0021 and 0022).
export const DEFAULT_NOTIFICATION_SETTINGS: Readonly<NotificationSettings> = {
  onFinished: true,
  onEachAnswer: false,
  onDeadlineReached: true,
};

export type NotificationRow = {
  notify_on_finished: boolean;
  notify_on_each_answer: boolean;
  notify_on_deadline_reached: boolean;
};

export const NOTIFICATION_SETTINGS = Object.keys(
  DEFAULT_NOTIFICATION_SETTINGS,
) as NotificationSetting[];

// The settings stored in a richter row, or the defaults without one.
export function notificationSettings(row: NotificationRow | undefined): NotificationSettings {
  if (!row) return { ...DEFAULT_NOTIFICATION_SETTINGS };
  return {
    onFinished: row.notify_on_finished,
    onEachAnswer: row.notify_on_each_answer,
    onDeadlineReached: row.notify_on_deadline_reached,
  };
}

// Why a Terminanfrage is finished: every invited guest answered, or no window is left for all.
export type FinishedReason = "all-answered" | "no-window";

// The e-mail the judge gets for an answer, if any. The answer that finished the Terminanfrage only
// gets the e-mail about that, never the one about the answer as well.
export function judgeEmailFor(
  settings: NotificationSettings,
  finished: FinishedReason | null,
): "finished" | "answer" | null {
  if (finished) return settings.onFinished ? "finished" : null;
  return settings.onEachAnswer ? "answer" : null;
}
