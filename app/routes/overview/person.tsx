import { Form, useActionData, useLoaderData, useNavigation } from "react-router";

import { listAbsences } from "~/adapters/appointments/absences.server";
import { findAppointmentParticipant } from "~/adapters/appointments/participants.server";
import { KernBody } from "~/components/shared/kern/KernBody";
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
import { PUBLISHED, requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import { confirmDraftPath, personAnswersPath } from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import { slotAnswerRows, type Person } from "./answers";
import { AnswersPage } from "./answers-page";
import { loadAnswers } from "./answers.server";
import { InvitationList, NotSentAlert } from "./guests";
import { resendInvitation } from "./invite.server";
import { whoIs } from "./people";

type Params = { params: { appointmentId?: string; participantId?: string } };

// Where sending an invitation again leads back to.
const INVITATION_ANCHOR = "einladung";

export async function loader({ request, params }: { request: Request } & Params) {
  const { user, id, appointment } = await requireOwnAppointment(request, params, {
    status: PUBLISHED,
    otherwise: confirmDraftPath,
  });
  const db = getDb();
  const person = await findAppointmentParticipant(db, user.id, id, params.participantId ?? "");
  if (!person) throw notFound();

  const open = appointment.status === "open";
  const [{ guests, slots }, absences] = await Promise.all([
    loadAnswers(user.id, id, Temporal.Now.instant(), { canResend: open }),
    listAbsences(db, person.id),
  ]);
  const guest = guests.find((row) => row.id === person.id);

  return {
    user,
    appointment: {
      id,
      aktenzeichen: appointment.aktenzeichen,
      court: courtName(appointment.courtCode) ?? null,
      responseDeadline: dayToWire(appointment.responseDeadline ?? null),
    },
    person: {
      id: person.id,
      email: person.email,
      safeId: person.safeId,
      name: person.name,
      viaGeneralLink: person.viaGeneralLink,
    } satisfies Person,
    slots: slotAnswerRows(slots, person.id),
    absences: absences.map(({ id: absenceId, start, end }) => ({
      id: absenceId,
      label: formatDaySpan(start, end),
    })),
    // People behind the general link were not invited.
    invitations: guest?.invitations ?? null,
    // The PDF to send through the ERV by hand, while the survey is open.
    ervPdf: open ? (guest?.ervPdf ?? null) : null,
  };
}

export function action(args: { request: Request } & Params) {
  return resendInvitation(
    args,
    (id, participantId) => `${personAnswersPath(id, participantId)}#${INVITATION_ANCHOR}`,
  );
}

// The ways to reach the person that the heading does not name already.
function contactLines(person: Person): string[] {
  const title = whoIs(person);
  return [person.email, person.safeId && `SAFE-ID: ${person.safeId}`].filter(
    (line): line is string => Boolean(line) && line !== title && line !== `SAFE-ID: ${title}`,
  );
}

export default function PersonAnswers() {
  const { user, appointment, person, slots, absences, invitations, ervPdf } =
    useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  const who = whoIs(person);
  const contact = contactLines(person);

  return (
    <AnswersPage
      user={user}
      appointment={appointment}
      kicker="Verfahrensbeteiligte"
      title={who}
      subtitle={
        person.viaGeneralLink ? (
          <KernBody className="kern-m-none">Hat über den allgemeinen Link geantwortet.</KernBody>
        ) : contact.length > 0 ? (
          <KernStack gap="xxs">
            {contact.map((line) => (
              <KernBody key={line} size="large" bold className="kern-m-none answers-page__contact">
                {line}
              </KernBody>
            ))}
          </KernStack>
        ) : undefined
      }
    >
      <KernStack as="section" gap="sm" aria-labelledby="person-zeitfenster" className="kern-w-full">
        <KernHeading size="medium" level={2} id="person-zeitfenster">
          Zeitfenster
        </KernHeading>
        <div className="answers-page__table">
          <KernTable caption="Zeitfenster" hideCaption striped className="kern-w-full">
            <KernTableHead>
              <KernRow>
                <KernColumn>Datum</KernColumn>
                <KernColumn>Uhrzeit</KernColumn>
                <KernColumn>Status</KernColumn>
              </KernRow>
            </KernTableHead>
            <KernTableBody>
              {slots.map(({ id, date, time, status }) => (
                <KernRow key={id}>
                  <KernCell>{date}</KernCell>
                  <KernCell>{time}</KernCell>
                  <KernCell>{status}</KernCell>
                </KernRow>
              ))}
            </KernTableBody>
          </KernTable>
        </div>
      </KernStack>

      <KernStack
        as="section"
        gap="sm"
        aria-labelledby="person-abwesenheiten"
        className="kern-w-full"
      >
        <KernHeading size="medium" level={2} id="person-abwesenheiten">
          Abwesenheiten
        </KernHeading>
        {absences.length === 0 ? (
          <KernBody>Keine Abwesenheiten geteilt.</KernBody>
        ) : (
          <ul className="answers-page__list">
            {absences.map(({ id, label }) => (
              <li key={id} className="answers-page__list-item">
                {label}
              </li>
            ))}
          </ul>
        )}
      </KernStack>

      {invitations && (
        <KernStack
          as="section"
          gap="sm"
          id={INVITATION_ANCHOR}
          aria-labelledby="person-einladung"
          className="kern-w-full"
        >
          <KernHeading size="medium" level={2} id="person-einladung">
            Einladung
          </KernHeading>
          {result?.notSent && <NotSentAlert who={result.notSent} />}
          <Form method="post">
            <InvitationList
              invitations={invitations}
              guest={person.id}
              who={who}
              pending={pending}
            />
          </Form>
          {ervPdf && (
            // A download, not a page: the browser fetches it, not the router.
            <KernLinkButton
              to={ervPdf}
              reloadDocument
              download
              style="secondary"
              className="kern-btn--small"
            >
              <KernIcon name="download" />
              <KernLabel>PDF für ERV</KernLabel>
            </KernLinkButton>
          )}
        </KernStack>
      )}
    </AnswersPage>
  );
}
