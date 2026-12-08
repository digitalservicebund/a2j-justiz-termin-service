import { redirect } from "react-router";

import { getAppointmentJudgeId } from "~/adapters/appointments/absences.server";
import { getSavedAnswer } from "~/adapters/appointments/survey.server";
import { getHearingSchedule } from "~/adapters/users/sitzungstage.server";
import { sitzungstageWithHours } from "~/core/domain/absence";
import { formatIsoWeekdays, formatTimeOfDay } from "~/core/domain/time/format";
import { getDb } from "~/database/database";
import { requireSurvey } from "~/lib/auth/survey-guard.server";
import { surveyPath, surveyResultPath } from "~/lib/web/paths";

type Args = { request: Request; params: { token?: string } };

// The guest whose Abwesenheiten the pages show: the one of a personal link, or the one the
// universal link created when they answered ("teilnehmer"). Only after the answer is saved: before
// that the guest is sent to the form. With no window left to agree on, the court starts a new
// Terminanfrage anyway, so the guest goes straight to the next steps.
export async function requireAnsweredGuest({ request, params }: Args) {
  const { token, survey } = await requireSurvey(params);
  // A personal link only ever acts for its own guest.
  const participantId =
    survey.participant?.id ?? new URL(request.url).searchParams.get("teilnehmer") ?? "";
  const answer = participantId
    ? await getSavedAnswer(getDb(), survey.appointmentId, participantId)
    : undefined;
  if (!answer) throw redirect(surveyPath(token));
  if (survey.slots.length === 0) throw redirect(surveyResultPath(token, participantId));
  return { token, survey, participantId };
}

// "Dienstags von 08:30 bis 16:30" for each of the judge's Sitzungstage, or just "Dienstags" when no
// hours are known for it. Empty when the judge has no Sitzungstage.
export async function loadJudgeSitzungstage(appointmentId: string): Promise<string[]> {
  const db = getDb();
  const judgeId = await getAppointmentJudgeId(db, appointmentId);
  if (!judgeId) return [];
  const schedule = await getHearingSchedule(db, judgeId);
  return sitzungstageWithHours(schedule).map(({ weekday, hours }) =>
    hours
      ? `${formatIsoWeekdays(weekday)} von ${formatTimeOfDay(hours.start)} bis ${formatTimeOfDay(hours.end)}`
      : formatIsoWeekdays(weekday),
  );
}
