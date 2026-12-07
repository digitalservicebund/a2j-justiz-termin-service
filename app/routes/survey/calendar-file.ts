import type { LoaderFunctionArgs } from "react-router";

import { getSavedAnswer } from "~/adapters/appointments/survey.server";
import { courtName } from "~/core/domain/court/court";
import { getDb } from "~/database/database";
import { requireSurvey } from "~/lib/auth/survey-guard.server";
import { createGuestCalendar, TERMIN_CALENDAR_CONTENT_TYPE } from "~/lib/calendar/termin-calendar";
import { notFound } from "~/lib/web/responses";

export const SURVEY_CALENDAR_FILENAME = "terminblocker.ics";

// The windows a guest said they are available in, as tentative events to block them in their own
// calendar. It is authorised like the page after answering: the survey link and the participant id
// of the answer. The file has no link to the judge's page and no survey link.
export async function loader({
  request,
  params,
}: Pick<LoaderFunctionArgs, "request" | "params">): Promise<Response> {
  const { survey } = await requireSurvey(params);
  const participantId = new URL(request.url).searchParams.get("teilnehmer") ?? "";
  const answer = participantId
    ? await getSavedAnswer(getDb(), survey.appointmentId, participantId)
    : undefined;
  if (!answer) throw notFound();

  const calendar = createGuestCalendar({
    aktenzeichen: survey.aktenzeichen,
    court: courtName(survey.courtCode),
    kind: "blocker",
    events: answer.available.map(({ id, start, end }) => ({
      uid: `terminblocker-${participantId}-${id}`,
      start,
      end,
    })),
  });
  return new Response(calendar, {
    headers: {
      "Content-Type": TERMIN_CALENDAR_CONTENT_TYPE,
      "Content-Disposition": `attachment; filename="${SURVEY_CALENDAR_FILENAME}"`,
      "Cache-Control": "no-store",
    },
  });
}
