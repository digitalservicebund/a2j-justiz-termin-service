import type { InvitationStatus } from "~/core/domain/invitation";
import type { InvitationChannel } from "~/database/types";

// The channels the app sends invitations through. "manual" only remains on invitations that judges
// recorded before the app sent them by itself.
export type SendChannel = "email" | "erv";

const CHANNELS: readonly SendChannel[] = ["email", "erv"];

// The intent of a button that sends an invitation again: "resend-<channel>:<participant id>".
export const resendIntent = (channel: SendChannel, participantId: string) =>
  `resend-${channel}:${participantId}`;

// Undefined for anything that is not a resend button.
export function parseResendIntent(
  intent: FormDataEntryValue | null,
): { channel: SendChannel; participantId: string } | undefined {
  if (typeof intent !== "string") return undefined;
  const match = /^resend-([a-z]+):(.+)$/.exec(intent);
  const channel = CHANNELS.find((known) => known === match?.[1]);
  if (!channel || !match?.[2]) return undefined;
  return { channel, participantId: match[2] };
}

const SENT_LABEL: Record<InvitationChannel, string> = {
  email: "Per E-Mail eingeladen",
  erv: "Per ERV eingeladen",
  manual: "Manuell eingeladen",
};

const FAILED_LABEL: Record<InvitationChannel, string> = {
  email: "Per E-Mail: nicht gesendet",
  erv: "Per ERV: nicht zugestellt",
  manual: "Manuell: nicht eingeladen",
};

// How an invitation went out, as the guest list shows it. Only an ERV invitation can be pending.
export function invitationLabel(channel: InvitationChannel, state: InvitationStatus): string {
  if (state === "pending") return "Per ERV: wird gesendet";
  if (state === "failed") return FAILED_LABEL[channel];
  return SENT_LABEL[channel];
}
