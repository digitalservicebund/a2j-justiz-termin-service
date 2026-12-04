// Which e-mails a judge gets about the answers to their Terminumfragen. The settings are read when
// an e-mail would go out, so a change also applies to Terminumfragen that are already running.

export type NotificationSettings = {
  // An e-mail when a Terminumfrage is finished: every invited guest answered, or no window is left.
  onFinished: boolean;
  // An e-mail for every answer, except the one that finished the Terminumfrage.
  onEachAnswer: boolean;
};

export type NotificationSetting = keyof NotificationSettings;

// The settings of a judge who has not chosen. The columns of the richter table have the same
// defaults (migration 0021).
export const DEFAULT_NOTIFICATION_SETTINGS: Readonly<NotificationSettings> = {
  onFinished: true,
  onEachAnswer: false,
};

export const NOTIFICATION_SETTINGS = Object.keys(
  DEFAULT_NOTIFICATION_SETTINGS,
) as NotificationSetting[];

// The settings stored in a richter row, or the defaults without one.
export function notificationSettings(
  row: { notify_on_finished: boolean; notify_on_each_answer: boolean } | undefined,
): NotificationSettings {
  if (!row) return { ...DEFAULT_NOTIFICATION_SETTINGS };
  return { onFinished: row.notify_on_finished, onEachAnswer: row.notify_on_each_answer };
}

// Why a Terminumfrage is finished: every invited guest answered, or no window is left for all.
export type FinishedReason = "all-answered" | "no-window";

// The e-mail the judge gets for an answer, if any. The answer that finished the Terminumfrage only
// gets the e-mail about that, never the one about the answer as well.
export function judgeEmailFor(
  settings: NotificationSettings,
  finished: FinishedReason | null,
): "finished" | "answer" | null {
  if (finished) return settings.onFinished ? "finished" : null;
  return settings.onEachAnswer ? "answer" : null;
}
