import { cookieBannerEntry } from "~/components/shared/CookieBanner.kitchen-sink";
import { notFoundEntry } from "~/components/shared/NotFoundPage.kitchen-sink";
import { adminEntry } from "~/routes/admin/admin.kitchen-sink";
import { newDomainEntry } from "~/routes/admin/domain-new.kitchen-sink";
import {
  secondFactorEntry,
  secondFactorSetupEntry,
} from "~/routes/admin/second-factor.kitchen-sink";
import { editUserEntry } from "~/routes/admin/user-edit.kitchen-sink";
import { newUserEntry } from "~/routes/admin/user-new.kitchen-sink";
import { agendaEntry } from "~/routes/calendar/agenda.kitchen-sink";
import { calendarSubscribeEntry } from "~/routes/calendar/subscribe.kitchen-sink";
import { cookieSettingsEntry } from "~/routes/cookies/cookie-settings.kitchen-sink";
import { confirmEntry } from "~/routes/draft/confirm.kitchen-sink";
import { createdEntry } from "~/routes/draft/created.kitchen-sink";
import { draftEntry } from "~/routes/draft/draft.kitchen-sink";
import {
  participantEmailEntry,
  participantSafeIdEntry,
} from "~/routes/draft/participant.kitchen-sink";
import { slotEntry } from "~/routes/draft/slot.kitchen-sink";
import { overviewDetailEntry } from "~/routes/overview/detail.kitchen-sink";
import { overviewEntry } from "~/routes/overview/overview.kitchen-sink";
import { personAnswersEntry } from "~/routes/overview/person.kitchen-sink";
import { overviewSelectConfirmEntry } from "~/routes/overview/select.confirm.kitchen-sink";
import { reviewFiltersEntry } from "~/routes/overview/select.filter.kitchen-sink";
import { reviewWindowsEntry } from "~/routes/overview/select.kitchen-sink";
import { startTimeEntry } from "~/routes/overview/select.start.kitchen-sink";
import { overviewSelectedEntry } from "~/routes/overview/selected.kitchen-sink";
import { slotAnswersEntry } from "~/routes/overview/slot-answers.kitchen-sink";
import { settingsEntry } from "~/routes/settings/settings.kitchen-sink";
import {
  setupSitzungstagEntry,
  sitzungstagEntry,
} from "~/routes/settings/sitzungstag.kitchen-sink";
import { setupDoneEntry } from "~/routes/setup/done.kitchen-sink";
import { setupResponseEntry } from "~/routes/setup/response.kitchen-sink";
import { setupEntry } from "~/routes/setup/setup.kitchen-sink";
import { surveyAbsenceEntry } from "~/routes/survey/absence.kitchen-sink";
import { surveyAbsencesEntry } from "~/routes/survey/absences.kitchen-sink";
import { surveyConfirmEntry } from "~/routes/survey/confirm.kitchen-sink";
import { surveyResultEntry } from "~/routes/survey/result.kitchen-sink";
import { surveyEntry } from "~/routes/survey/survey.kitchen-sink";
import { surveyWindowEntry } from "~/routes/survey/window.kitchen-sink";
import { welcomeEntry } from "~/routes/welcome/welcome.kitchen-sink";

import type { KitchenSinkEntry } from "./entry";

// Every entry of the kitchen sink, in the order the index lists them. Add a route's entry here.
export const kitchenSinkEntries: readonly KitchenSinkEntry[] = [
  welcomeEntry,
  overviewEntry,
  draftEntry,
  slotEntry,
  participantSafeIdEntry,
  participantEmailEntry,
  confirmEntry,
  createdEntry,
  overviewDetailEntry,
  personAnswersEntry,
  slotAnswersEntry,
  reviewWindowsEntry,
  reviewFiltersEntry,
  startTimeEntry,
  overviewSelectConfirmEntry,
  overviewSelectedEntry,
  agendaEntry,
  calendarSubscribeEntry,
  surveyEntry,
  surveyWindowEntry,
  surveyConfirmEntry,
  surveyAbsencesEntry,
  surveyAbsenceEntry,
  surveyResultEntry,
  setupEntry,
  setupSitzungstagEntry,
  setupResponseEntry,
  setupDoneEntry,
  settingsEntry,
  sitzungstagEntry,
  adminEntry,
  newUserEntry,
  editUserEntry,
  newDomainEntry,
  secondFactorSetupEntry,
  secondFactorEntry,
  cookieSettingsEntry,
  cookieBannerEntry,
  notFoundEntry,
];

export function findKitchenSinkState(
  entryId: string | undefined,
  stateId: string | undefined,
): { entry: KitchenSinkEntry; state: KitchenSinkEntry["states"][string] } | undefined {
  const entry = kitchenSinkEntries.find(({ id }) => id === entryId);
  const state = entry && stateId !== undefined ? entry.states[stateId] : undefined;
  return entry && state ? { entry, state } : undefined;
}
