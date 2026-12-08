import { Form, useNavigation } from "react-router";

import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBadge, type KernBadgeType } from "~/components/shared/kern/KernBadge";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import {
  KernCell,
  KernColumn,
  KernRow,
  KernRowHeader,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "~/components/shared/kern/KernTable";
import type { InvitationStatus } from "~/core/domain/invitation";

import { resendIntent, type SendChannel } from "./invitation";

import "./guests.css";

// A guest as the detail page shows them. The invitations, newest first, are already worded for
// display.
export type GuestRow = {
  id: string;
  email: string | null;
  safeId: string | null;
  name: string | null;
  // Where the guest's invitation is downloaded as a PDF for the ERV. Null without a SAFE-ID.
  ervPdf: string | null;
  // `resend` is set on the newest invitation of a channel that did not go out, while the survey is
  // open.
  invitations: Array<{ label: string; state: InvitationStatus; at: string; resend?: SendChannel }>;
};

// Sends an invitation that did not go out again. The visible label is short; the accessible name
// says which invitation it sends.
function ResendButton({
  channel,
  guest,
  who,
  disabled,
}: Readonly<{ channel: SendChannel; guest: string; who: string; disabled: boolean }>) {
  return (
    <KernButton
      type="submit"
      name="intent"
      value={resendIntent(channel, guest)}
      style="secondary"
      className="kern-btn--small"
      disabled={disabled}
    >
      <KernIcon name="autorenew" />
      <KernLabel>
        Erneut senden{" "}
        <span className="kern-sr-only">
          {channel === "email" ? "per E-Mail" : "über das ERV"} an {who}
        </span>
      </KernLabel>
    </KernButton>
  );
}

const BADGE: Record<InvitationStatus, KernBadgeType> = {
  pending: "info",
  sent: "success",
  failed: "danger",
};

// Every invitation with how and when it went out, newest first. One that did not go out offers to
// send it again.
function InvitationStatus({
  invitations,
  guest,
  who,
  pending,
}: Readonly<{
  invitations: GuestRow["invitations"];
  guest: string;
  who: string;
  pending: boolean;
}>) {
  if (invitations.length === 0) {
    return <KernBadge type="custom-grey">Nicht eingeladen</KernBadge>;
  }
  return (
    <KernStack as="ul" gap="sm" className="guests__invitations">
      {invitations.map(({ label, state, at, resend }) => (
        <KernStack as="li" key={`${label} ${at}`} gap="xxs" align="start">
          <KernBadge type={BADGE[state]}>{label}</KernBadge>
          <span className="guests__muted">am {at}</span>
          {resend && <ResendButton channel={resend} guest={guest} who={who} disabled={pending} />}
        </KernStack>
      ))}
    </KernStack>
  );
}

// Where an invitation leads back to, so the judge sees the guest they just invited.
export const GUESTS_ANCHOR = "verfahrensbeteiligte";

// The people the judge listed and whether and how each was invited. The app invites them when the
// Terminanfrage is created; an invitation that did not go out can be sent again while the survey is
// open. With `ervPdf`, a guest with a SAFE-ID also gets their invitation as a PDF to send by hand.
export function Guests({
  guests,
  ervPdf = false,
  notSent,
}: Readonly<{
  guests: GuestRow[];
  ervPdf?: boolean;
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
      {notSent && (
        <KernAlert
          type="error"
          title={`Die Einladung an ${notSent} konnte nicht gesendet werden.`}
          message="Versuchen Sie es später erneut oder laden Sie die Person auf anderem Weg ein."
        />
      )}
      {guests.length === 0 ? (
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
                <KernColumn>Person</KernColumn>
                <KernColumn>Einladung</KernColumn>
              </KernRow>
            </KernTableHead>
            <KernTableBody>
              {guests.map((guest) => {
                const who = guest.name ?? guest.email ?? guest.safeId ?? "";
                return (
                  <KernRow key={guest.id}>
                    <KernRowHeader>
                      <KernStack gap="xxs">
                        {guest.name && <span>{guest.name}</span>}
                        {guest.email && <span>{guest.email}</span>}
                        {guest.safeId && (
                          <span className="guests__safe-id">SAFE-ID: {guest.safeId}</span>
                        )}
                      </KernStack>
                    </KernRowHeader>
                    <KernCell>
                      <KernStack gap="sm" align="start">
                        <InvitationStatus
                          invitations={guest.invitations}
                          guest={guest.id}
                          who={who}
                          pending={pending}
                        />
                        {ervPdf && guest.ervPdf && (
                          // A download, not a page: the browser fetches it, not the router.
                          <KernLinkButton
                            to={guest.ervPdf}
                            reloadDocument
                            download
                            style="secondary"
                            className="kern-btn--small"
                          >
                            <KernIcon name="download" />
                            <KernLabel>
                              PDF für ERV <span className="kern-sr-only">für {who}</span>
                            </KernLabel>
                          </KernLinkButton>
                        )}
                      </KernStack>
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
