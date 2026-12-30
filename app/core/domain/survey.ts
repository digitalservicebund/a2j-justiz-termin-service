import {
  checkAvailability,
  remainingWindows,
  type Slot,
  type SlotAnswer,
  type SlotWindow,
} from "./availability.ts";
import type { FinishedReason } from "./notification-settings.ts";

// Where a Terminanfrage stands when a guest sends an answer, read under the lock on its row.
export type SurveyState = {
  // Only an open Terminanfrage takes answers.
  open: boolean;
  // A personal link answers once. False behind the universal link, which always starts a new
  // participant, and true for a personal link of another Terminanfrage.
  alreadyAnswered: boolean;
  minDurationMinutes: number | null;
  // Every proposed slot. Guests are offered all of them, whatever the others answered.
  slots: Slot[];
  // The invited guests (personal links), and how many of them other than the one answering have
  // not answered yet. Guests of the universal link are not invited, so they are not counted.
  invited: number;
  waitingFor: number;
  // Whether the judge was already told that the Terminanfrage is finished.
  finishedNotified: boolean;
  // How many guests answered through the universal link so far. Null for an answer through a
  // personal link, which the limit below does not cover.
  universalGuests: number | null;
};

// At most this many guests answer one Terminanfrage through its universal link. The link is
// anonymous and can be passed on, so without a limit anyone holding it could add any number of
// answers, and each one can send the judge an e-mail.
export const MAX_UNIVERSAL_GUESTS = 20;

// "full": the universal link reached MAX_UNIVERSAL_GUESTS.
export type AnswerRejection = "closed" | "answered" | "full" | "unavailable";

export type AcceptedAnswer = {
  // One per proposed slot: whether the guest is available in it.
  responses: Array<{ slotId: string; available: boolean }>;
  // The availability windows, merged per slot.
  windows: SlotWindow[];
  // Why this answer finished the Terminanfrage, if it did and the judge was not told before.
  finished: FinishedReason | null;
};

// Why the Terminanfrage is finished after an answer, if it is: every invited guest answered. One
// without invited guests is never finished, as anyone with the universal link could still answer.
// Answers that leave no window for everyone do not finish it: the judge decides what to do.
export function finishedReason(
  state: Pick<SurveyState, "invited" | "waitingFor">,
): FinishedReason | null {
  return state.invited > 0 && state.waitingFor === 0 ? "all-answered" : null;
}

// Whether the answer is taken. A guest is offered every proposed slot. The availability windows have
// to lie within them; a slot without one is answered with "not available".
export function stateAfterAnswer(
  state: SurveyState,
  availability: SlotWindow[],
): { ok: true; answer: AcceptedAnswer } | { ok: false; reason: AnswerRejection } {
  if (!state.open) return { ok: false, reason: "closed" };
  if (state.alreadyAnswered) return { ok: false, reason: "answered" };
  if (state.universalGuests !== null && state.universalGuests >= MAX_UNIVERSAL_GUESTS) {
    return { ok: false, reason: "full" };
  }

  const offered = remainingWindows(state.slots, [], state.minDurationMinutes);
  const checked = checkAvailability(availability, offered, state.minDurationMinutes);
  if (!checked.ok) return { ok: false, reason: "unavailable" };

  const slotIds = [...new Set(offered.map(({ slotId }) => slotId))];
  const answers: SlotAnswer[] = slotIds.map((slotId) => ({
    slotId,
    windows: checked.windows
      .filter((window) => window.slotId === slotId)
      .map(({ start, end }) => ({ start, end })),
  }));

  return {
    ok: true,
    answer: {
      responses: answers.map(({ slotId, windows }) => ({ slotId, available: windows.length > 0 })),
      windows: checked.windows,
      finished: state.finishedNotified ? null : finishedReason(state),
    },
  };
}
