import { answerReceivedEmailEntry } from "~/lib/email/answer-received-email.kitchen-sink.server";
import { deadlineReachedEmailEntry } from "~/lib/email/deadline-reached-email.kitchen-sink.server";
import { deadlineReminderEmailEntry } from "~/lib/email/deadline-reminder-email.kitchen-sink.server";
import { deliveryFailedEmailEntry } from "~/lib/email/delivery-failed-email.kitchen-sink.server";
import { invitationEmailEntry } from "~/lib/email/invitation-email.kitchen-sink.server";
import { surveyFinishedEmailEntry } from "~/lib/email/survey-finished-email.kitchen-sink.server";

import type { KitchenSinkEmailEntry, KitchenSinkEmailState } from "./email-entry";

// Every e-mail entry of the kitchen sink, in the order the index lists them. Add an e-mail's entry
// here.
export const kitchenSinkEmailEntries: readonly KitchenSinkEmailEntry[] = [
  surveyFinishedEmailEntry,
  answerReceivedEmailEntry,
  invitationEmailEntry,
  deadlineReminderEmailEntry,
  deadlineReachedEmailEntry,
  deliveryFailedEmailEntry,
];

export function findKitchenSinkEmail(
  entryId: string | undefined,
  stateId: string | undefined,
): KitchenSinkEmailState | undefined {
  const entry = kitchenSinkEmailEntries.find(({ id }) => id === entryId);
  return entry && stateId !== undefined ? entry.states[stateId] : undefined;
}
