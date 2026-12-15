import { useLoaderData } from "react-router";

import { KernBody } from "~/components/shared/kern/KernBody";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import {
  KernCell,
  KernColumn,
  KernRow,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "~/components/shared/kern/KernTable";
import { windowKey } from "~/core/domain/availability";
import { courtName } from "~/core/domain/court/court";
import { formatRangeLong } from "~/core/domain/time/format";
import type { TimeRange } from "~/core/domain/time/time-range";
import { dayToWire } from "~/core/domain/time/wire";
import { PUBLISHED, requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import { confirmDraftPath, startTimePath } from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import { peopleOf, personAnswers } from "./answers";
import { AnswersPage } from "./answers-page";
import { loadAnswers } from "./answers.server";
import { Contact } from "./people";
import { defaultQuery } from "./review.schema";
import { windowSearch } from "./select.schema";

type Params = { params: { appointmentId?: string; slotId?: string } };

export async function loader({ request, params }: { request: Request } & Params) {
  const { user, id, appointment } = await requireOwnAppointment(request, params, {
    status: PUBLISHED,
    otherwise: confirmDraftPath,
  });
  const { guests, slots } = await loadAnswers(user.id, id, Temporal.Now.instant());
  const slot = slots.find((candidate) => candidate.id === params.slotId);
  if (!slot) throw notFound();

  const open = appointment.status === "open";
  return {
    user,
    appointment: {
      id,
      aktenzeichen: appointment.aktenzeichen,
      court: courtName(appointment.courtCode) ?? null,
      responseDeadline: dayToWire(appointment.responseDeadline ?? null),
    },
    title: formatRangeLong(slot),
    people: personAnswers(slot, peopleOf(guests, slots)),
    // While the survey is open, the Termin can be chosen in what the answers left of the window:
    // "Termin auswählen" opens the Startzeit of the first window that is left, with everyone required
    // and on any weekday, so the Sitzungstage do not hide it. A window nobody else can make any more
    // is not offered there.
    select: !open ? "closed" : (firstWindowPath(id, slot.id, slot.remaining[0]) ?? "ruledOut"),
  };
}

function firstWindowPath(id: string, slotId: string, first: TimeRange | undefined) {
  if (!first) return undefined;
  const key = windowKey({ slotId, ...first });
  return startTimePath(id, windowSearch(key, { ...defaultQuery, sitzungstageOnly: false }));
}

export default function SlotAnswers() {
  const { user, appointment, title, people, select } = useLoaderData<typeof loader>();
  return (
    <AnswersPage user={user} appointment={appointment} kicker="Zeitfenster" title={title}>
      {select === "ruledOut" ? (
        <KernBody className="kern-m-none">
          In diesem Zeitfenster haben nicht alle Verfahrensbeteiligten Zeit.
        </KernBody>
      ) : select !== "closed" ? (
        <KernLinkButton to={select} style="secondary">
          <KernLabel>Termin auswählen</KernLabel>
        </KernLinkButton>
      ) : null}
      {people.length === 0 ? (
        <KernBody>Sie haben keine Verfahrensbeteiligten angegeben.</KernBody>
      ) : (
        <div className="answers-page__table">
          <KernTable caption="Rückmeldungen" hideCaption striped className="kern-w-full">
            <KernTableHead>
              <KernRow>
                <KernColumn>SAFE-ID / E-Mail-Adresse</KernColumn>
                <KernColumn>Name</KernColumn>
                <KernColumn>Status</KernColumn>
              </KernRow>
            </KernTableHead>
            <KernTableBody>
              {people.map((person) => (
                <KernRow key={person.id}>
                  <KernCell>
                    <Contact person={person} />
                  </KernCell>
                  <KernCell>{person.name}</KernCell>
                  <KernCell>{person.status}</KernCell>
                </KernRow>
              ))}
            </KernTableBody>
          </KernTable>
        </div>
      )}
    </AnswersPage>
  );
}
