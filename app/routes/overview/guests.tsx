import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBadge, type KernBadgeType } from "~/components/shared/kern/KernBadge";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernStack } from "~/components/shared/kern/KernStack";
import type { InvitationStatus } from "~/core/domain/invitation";

import { resendIntent, type SendChannel } from "./invitation";

import "./guests.css";

// A guest the judge listed, with their invitations. The invitations, newest first, are already
// worded for display.
export type GuestRow = {
  id: string;
  email: string | null;
  safeId: string | null;
  name: string | null;
  // Where the guest's invitation is downloaded as a PDF for the ERV. Null without a SAFE-ID.
  ervPdf: string | null;
  // The newest invitation of a channel did not go out.
  failed: boolean;
  // `resend` is set on the newest invitation of a channel that did not go out, while the survey is
  // open.
  invitations: Array<{ label: string; state: InvitationStatus; at: string; resend?: SendChannel }>;
};

// Where sending an invitation again leads back to, so the judge sees the guest again.
export const GUESTS_ANCHOR = "verfahrensbeteiligte";

// Sends an invitation that did not go out again. It belongs in a form that posts to the page. The
// visible label is short; the accessible name says which invitation it sends.
export function ResendButton({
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
export function InvitationList({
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

// Sending an invitation again failed as well.
export function NotSentAlert({ who }: Readonly<{ who: string }>) {
  return (
    <KernAlert
      type="error"
      title={`Die Einladung an ${who} konnte nicht gesendet werden.`}
      message="Versuchen Sie es später erneut oder laden Sie die Person auf anderem Weg ein."
    />
  );
}
