import { data, redirect, useActionData, useLoaderData } from "react-router";

import { issueResponseOverview, saveAnswer } from "~/adapters/appointments/survey.server";
import { getJudgeNotificationSettings } from "~/adapters/users/richter.server";
import { AppShell } from "~/components/shared/AppShell";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { ResponseDeadlineItem } from "~/components/shared/ResponseDeadlineItem";
import { ReviewPage } from "~/components/shared/ReviewPage";
import { courtName } from "~/core/domain/court/court";
import { judgeEmailFor, type FinishedReason } from "~/core/domain/notification-settings";
import { MAX_UNIVERSAL_GUESTS } from "~/core/domain/survey";
import { dayToWire } from "~/core/domain/time/wire";
import { getDb } from "~/database/database";
import { requireSurvey } from "~/lib/auth/survey-guard.server";
import { sendAnswerReceivedEmail } from "~/lib/email/send-answer-received-email";
import { sendSurveyFinishedEmail } from "~/lib/email/send-survey-finished-email";
import { log } from "~/lib/infra/logging";
import { surveyAbsencesPath, surveyPath } from "~/lib/web/paths";
import { badRequest } from "~/lib/web/responses";

import "./survey.css";
import {
  describeAnswers,
  readValues,
  surveyBreadcrumbs,
  surveySearch,
  validateSurvey,
} from "./schema";

type Params = { params: { token?: string } };

export async function loader({ request, params }: { request: Request } & Params) {
  const { token, survey } = await requireSurvey(params);
  // Nothing can be answered without a window; the form page says so.
  if (survey.slots.length === 0) throw redirect(surveyPath(token));
  const values = readValues(new URL(request.url).searchParams);
  const needsName = !survey.participant;

  // Without a valid answer there is nothing to review, so the guest answers again.
  const result = validateSurvey(values, {
    needsName,
    offered: survey.slots,
    minDurationMinutes: survey.minDurationMinutes,
  });
  if (!result.success) throw redirect(surveyPath(token, surveySearch(values)));

  return {
    values,
    needsName,
    aktenzeichen: survey.aktenzeichen,
    court: courtName(survey.courtCode) ?? null,
    responseDeadline: dayToWire(survey.responseDeadline),
    name: survey.participant?.name ?? result.name,
    answers: describeAnswers(survey.slots, result.availability),
    // Which design the review follows: without any window the guest is not available at all.
    none: result.availability.length === 0,
  };
}

// Tells the judge, if their settings ask for it, that the answer finished the Terminanfrage, or
// else about the answer, and where the appointment stands now. The answer is saved either way.
async function notifyJudge(
  appointmentId: string,
  responder: { id: string; name: string },
  finished: FinishedReason | null,
) {
  const settings = await getJudgeNotificationSettings(getDb(), appointmentId);
  const email = settings && judgeEmailFor(settings, finished);
  if (!email) return;
  // Only a mail that goes out takes the next calendar SEQUENCE.
  const overview = await issueResponseOverview(getDb(), appointmentId);
  if (!overview) return;
  if (email === "finished" && finished) {
    await sendSurveyFinishedEmail(overview, finished, responder.id);
  } else await sendAnswerReceivedEmail(overview, responder);
}

export async function action({ request, params }: { request: Request } & Params) {
  const { token, survey } = await requireSurvey(params);
  if (survey.slots.length === 0) return redirect(surveyPath(token));
  const form = await request.formData();
  const intent = form.get("intent");
  const values = readValues(form);
  const back = surveyPath(token, surveySearch(values));

  if (intent === "back") return redirect(back);
  if (intent !== "finish") throw badRequest();

  const result = validateSurvey(values, {
    needsName: !survey.participant,
    offered: survey.slots,
    minDurationMinutes: survey.minDurationMinutes,
  });
  if (!result.success) return redirect(back);

  const name = survey.participant?.name ?? result.name;
  const saved = await saveAnswer(getDb(), {
    appointmentId: survey.appointmentId,
    name,
    participantId: survey.participant?.id,
    availability: result.availability,
  });
  // The universal link took its last guest: the guest is told, and the answer is not saved.
  if (!saved.saved && saved.reason === "full") {
    log.warn({ appointmentId: survey.appointmentId }, "Universal link full, answer refused");
    return data({ full: true }, { status: 409 });
  }
  // Another answer ruled a window out in the meantime, or the survey closed: the form shows
  // what is left, or the page is gone.
  if (!saved.saved) return redirect(back);
  await notifyJudge(survey.appointmentId, { id: saved.participantId, name }, saved.finished);
  // Next comes the optional step to share Abwesenheiten, then the next steps.
  return redirect(surveyAbsencesPath(token, saved.participantId));
}

export default function SurveyConfirm() {
  const { values, needsName, aktenzeichen, court, responseDeadline, name, answers } =
    useLoaderData<typeof loader>();
  const full = useActionData<typeof action>()?.full === true;
  return (
    <AppShell breadcrumbs={surveyBreadcrumbs}>
      <ReviewPage
        wide
        notice={
          full && (
            <KernAlert
              type="error"
              title="Über diesen Link können keine weiteren Antworten abgegeben werden."
              message={`Für diese Terminanfrage haben bereits ${MAX_UNIVERSAL_GUESTS} Personen über diesen Link geantwortet. Ihre Antwort wurde nicht gespeichert. Bitte wenden Sie sich an das Gericht.`}
            />
          )
        }
        sections={[
          {
            id: "verhandlungsdaten",
            title: "Verhandlungsdaten",
            editable: false,
            children: (
              <KernDescriptionList>
                <KernDescriptionListItem label="Aktenzeichen">
                  {aktenzeichen}
                </KernDescriptionListItem>
                {court && (
                  <KernDescriptionListItem label="Gericht">{court}</KernDescriptionListItem>
                )}
                <ResponseDeadlineItem day={responseDeadline} />
              </KernDescriptionList>
            ),
          },
          // A personal link already names the guest, and the review has nothing to check there.
          ...(needsName
            ? [
                {
                  id: "teilnehmer",
                  title: "Ihre Daten",
                  children: (
                    <KernDescriptionList>
                      <KernDescriptionListItem label="Name">{name}</KernDescriptionListItem>
                    </KernDescriptionList>
                  ),
                },
              ]
            : []),
          {
            id: "zeitfenster",
            title: "Zeitfenster",
            children: (
              <KernDescriptionList>
                {answers.map(({ key, label, lines }) => (
                  <KernDescriptionListItem key={key} label={label}>
                    <ul className="review-page__list">
                      {lines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </KernDescriptionListItem>
                ))}
              </KernDescriptionList>
            ),
          },
        ]}
        submit={{ label: "Terminanfrage abschließen", intent: "finish" }}
      >
        {needsName && <input type="hidden" name="name" value={values.name} />}
        {values.available.map((id) => (
          <input key={id} type="hidden" name="verfuegbar" value={id} />
        ))}
        {values.none && <input type="hidden" name="keines" value="1" />}
      </ReviewPage>
    </AppShell>
  );
}
