import { Form, redirect, useLoaderData, useNavigation } from "react-router";

import { deleteAbsence, listAbsences } from "~/adapters/appointments/absences.server";
import { EmptyState } from "~/components/shared/EmptyState";
import { FormActions } from "~/components/shared/FormLayout";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import {
  KernCell,
  KernColumn,
  KernRow,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "~/components/shared/kern/KernTable";
import { courtName } from "~/core/domain/court/court";
import { formatDaySpan } from "~/core/domain/time/format";
import { dayToWire } from "~/core/domain/time/wire";
import { getDb } from "~/database/database";
import { NEW_ITEM, surveyAbsencePath, surveyAbsencesPath, surveyResultPath } from "~/lib/web/paths";
import { badRequest, notFound } from "~/lib/web/responses";

import { AbsenceLayout } from "./absence-layout";

import "./absences.css";
import { loadJudgeSitzungstage, requireAnsweredGuest } from "./absences.server";

type Args = { request: Request; params: { token?: string } };

export async function loader(args: Args) {
  const { token, survey, participantId } = await requireAnsweredGuest(args);
  const [absences, sitzungstage] = await Promise.all([
    listAbsences(getDb(), participantId),
    loadJudgeSitzungstage(survey.appointmentId),
  ]);
  return {
    aktenzeichen: survey.aktenzeichen,
    court: courtName(survey.courtCode) ?? null,
    responseDeadline: dayToWire(survey.responseDeadline),
    sitzungstage,
    absences: absences.map(({ id, start, end }) => ({
      id,
      label: formatDaySpan(start, end),
      editPath: surveyAbsencePath(token, participantId, id),
    })),
    addDayPath: surveyAbsencePath(token, participantId, NEW_ITEM, "tag"),
    addRangePath: surveyAbsencePath(token, participantId, NEW_ITEM, "zeitraum"),
    nextPath: surveyResultPath(token, participantId),
  };
}

// The delete buttons of the rows submit "delete:<id>".
const INTENT = "intent";
const DELETE = "delete:";

export async function action(args: Args) {
  const { token, participantId } = await requireAnsweredGuest(args);
  const intent = (await args.request.formData()).get(INTENT);
  if (typeof intent !== "string" || !intent.startsWith(DELETE) || intent === DELETE) {
    throw badRequest();
  }
  if (!(await deleteAbsence(getDb(), participantId, intent.slice(DELETE.length)))) {
    throw notFound();
  }
  return redirect(surveyAbsencesPath(token, participantId));
}

const ABSENCES_HEADING =
  "Optional: Teilen Sie Abwesenheiten mit dem Gericht. Das erhöht die Wahrscheinlichkeit, einen passenden Termin zu finden.";

// The empty form that the delete buttons of the table submit.
const DELETE_FORM = "abwesenheit-loeschen";

export default function SurveyAbsences() {
  const {
    aktenzeichen,
    court,
    responseDeadline,
    sitzungstage,
    absences,
    addDayPath,
    addRangePath,
    nextPath,
  } = useLoaderData<typeof loader>();
  const pending = useNavigation().state !== "idle";

  return (
    <AbsenceLayout aktenzeichen={aktenzeichen} court={court} responseDeadline={responseDeadline}>
      <KernStack gap="xl">
        <KernStack gap="sm">
          <KernHeading size="large" level={1}>
            {ABSENCES_HEADING}
          </KernHeading>
          <KernBody className="kern-m-none">Fügen Sie zum Beispiel Ihren Urlaub hinzu.</KernBody>
        </KernStack>

        {sitzungstage.length > 0 && (
          // Looks like a KERN info alert, but is no alert: it is there from the start.
          <section className="kern-alert kern-alert--info" aria-labelledby="verhandlungszeiten">
            <div className="kern-alert__header">
              <span className="kern-icon kern-icon--info" aria-hidden="true"></span>
              <h2 className="kern-title absences__info-title" id="verhandlungszeiten">
                Verhandlungszeiten des Richters bzw. der Richterin
              </h2>
            </div>
            <div className="kern-alert__body">
              <ul className="absences__sitzungstage">
                {sitzungstage.map((line) => (
                  <li key={line} className="kern-body">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <KernStack gap="md">
          <KernCluster gap="sm">
            <KernLinkButton style="secondary" to={addDayPath}>
              <KernIcon name="add" />
              <KernLabel>Tag hinzufügen</KernLabel>
            </KernLinkButton>
            <KernLinkButton style="secondary" to={addRangePath}>
              <KernIcon name="add" />
              <KernLabel>Zeitraum hinzufügen</KernLabel>
            </KernLinkButton>
          </KernCluster>

          <Form method="post" id={DELETE_FORM} hidden />
          {absences.length === 0 ? (
            <EmptyState>Sie haben keine Abwesenheiten hinzugefügt.</EmptyState>
          ) : (
            <KernTable caption="Abwesenheiten" hideCaption className="absences__table kern-w-full">
              <KernTableHead>
                <KernRow>
                  <KernColumn>Abwesenheiten</KernColumn>
                  <KernColumn variant="action">Aktionen</KernColumn>
                </KernRow>
              </KernTableHead>
              <KernTableBody>
                {absences.map(({ id, label, editPath }) => (
                  <KernRow key={id}>
                    <KernCell>{label}</KernCell>
                    <KernCell variant="action">
                      <KernCluster wrap={false} gap="sm" justify="end">
                        <KernLinkButton
                          style="secondary"
                          className="kern-btn--x-small"
                          to={editPath}
                          aria-label={`Abwesenheit ${label} bearbeiten`}
                        >
                          <KernIcon name="edit" />
                        </KernLinkButton>
                        <KernButton
                          type="submit"
                          form={DELETE_FORM}
                          name={INTENT}
                          value={`${DELETE}${id}`}
                          style="secondary"
                          className="kern-btn--x-small"
                          disabled={pending}
                          aria-label={`Abwesenheit ${label} löschen`}
                        >
                          <KernIcon name="delete" />
                        </KernButton>
                      </KernCluster>
                    </KernCell>
                  </KernRow>
                ))}
              </KernTableBody>
            </KernTable>
          )}
        </KernStack>

        <FormActions>
          <KernLinkButton to={nextPath}>
            <KernLabel>Weiter</KernLabel>
          </KernLinkButton>
        </FormActions>
      </KernStack>
    </AbsenceLayout>
  );
}
