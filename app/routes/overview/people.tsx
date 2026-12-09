import { Form, useNavigation } from "react-router";

import { ArrowLink } from "~/components/shared/ArrowLink";
import { KernBadge } from "~/components/shared/kern/KernBadge";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernStack } from "~/components/shared/kern/KernStack";
import {
  KernCell,
  KernColumn,
  KernRow,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "~/components/shared/kern/KernTable";

import type { Person, PersonRow } from "./answers";
import { GUESTS_ANCHOR, NotSentAlert, ResendButton } from "./guests";

import "./guests.css";

// What a person is called in a sentence or an accessible name.
export const whoIs = ({ name, email, safeId }: Person) => name ?? email ?? safeId ?? "";

// The column "SAFE-ID / E-Mail-Adresse": how the court reaches the person. People who answered
// behind the general link only gave a name.
export function Contact({ person }: Readonly<{ person: Person }>) {
  if (person.viaGeneralLink) {
    return <span className="guests__muted">Allgemeiner Link</span>;
  }
  return (
    <KernStack gap="xxs">
      {person.email && <span>{person.email}</span>}
      {person.safeId && <span className="guests__safe-id">{person.safeId}</span>}
    </KernStack>
  );
}

// The people of the Terminanfrage, what each shared, and an arrow to their page. An invitation
// that needs the judge shows below the contact: none was sent, or it did not go out, which can be
// sent again from here while the survey is open.
export function People({
  people,
  notSent,
}: Readonly<{
  people: PersonRow[];
  // The name of a guest whose invitation could not be sent again.
  notSent?: string;
}>) {
  const pending = useNavigation().state !== "idle";
  return (
    <KernStack
      as="section"
      gap="sm"
      id={GUESTS_ANCHOR}
      aria-labelledby="guests-heading"
      className="kern-w-full"
    >
      <KernHeading size="medium" level={2} id="guests-heading">
        Verfahrensbeteiligte
      </KernHeading>
      {notSent && <NotSentAlert who={notSent} />}
      {people.length === 0 ? (
        <KernBody>Sie haben keine Verfahrensbeteiligten angegeben.</KernBody>
      ) : (
        <Form method="post" className="guests__table-scroll">
          <KernTable
            caption="Verfahrensbeteiligte"
            hideCaption
            striped
            className="guests__table kern-w-full"
          >
            <KernTableHead>
              <KernRow>
                <KernColumn>SAFE-ID / E-Mail-Adresse</KernColumn>
                <KernColumn>Name</KernColumn>
                <KernColumn>Geteilte Angaben</KernColumn>
                <KernColumn variant="action">Aktionen</KernColumn>
              </KernRow>
            </KernTableHead>
            <KernTableBody>
              {people.map((person) => {
                const who = whoIs(person);
                return (
                  <KernRow key={person.id}>
                    <KernCell>
                      <KernStack gap="xs" align="start">
                        <Contact person={person} />
                        {person.invitation === "none" && (
                          <KernBadge type="custom-grey">Nicht eingeladen</KernBadge>
                        )}
                        {person.invitation === "failed" && (
                          <KernBadge type="danger">Einladung nicht gesendet</KernBadge>
                        )}
                      </KernStack>
                    </KernCell>
                    <KernCell>{person.name}</KernCell>
                    <KernCell>{person.shared}</KernCell>
                    <KernCell variant="action">
                      <KernCluster gap="sm" align="center" justify="end" wrap={false}>
                        {person.resend.map((channel) => (
                          <ResendButton
                            key={channel}
                            channel={channel}
                            guest={person.id}
                            who={who}
                            disabled={pending}
                          />
                        ))}
                        <ArrowLink to={person.href} label={`Angaben von ${who} ansehen`} />
                      </KernCluster>
                    </KernCell>
                  </KernRow>
                );
              })}
            </KernTableBody>
          </KernTable>
        </Form>
      )}
    </KernStack>
  );
}
