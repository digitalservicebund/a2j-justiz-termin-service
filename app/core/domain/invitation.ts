// "pending": handed to the Basisdienst: ERV Versand, which has not replied yet
// "sent": went out; e-mail and manual invitations are sent when they are recorded
// "failed": the ERV did not deliver it
export type InvitationStatus = "pending" | "sent" | "failed";

// How an ERV invitation ended: sent, or not delivered and why.
export type ErvSettlement = { status: "sent" } | { status: "failed"; failure: string };

// How long the ERV may take to reply, as the default timeout of the Basisdienst's client. After
// that, a pending invitation counts as not delivered. A reply that still comes settles it anyway.
export const ERV_REPLY_TIMEOUT_MS = 5 * 60 * 1000;

// Whether an invitation went out, as the judge sees it at `now`.
export function invitationState(
  { status, at }: { status: InvitationStatus; at: Temporal.Instant },
  now: Temporal.Instant,
): InvitationStatus {
  if (status === "pending" && now.epochMilliseconds - at.epochMilliseconds > ERV_REPLY_TIMEOUT_MS) {
    return "failed";
  }
  return status;
}

type InvitedGuest = {
  email: string | null;
  invitations: ReadonlyArray<{ channel: string; status: InvitationStatus }>;
};

// The address to tell a guest about the Termin by e-mail: only a guest the app invited by e-mail.
// Guests invited through the ERV or outside the app, and guests of the universal link, are not
// mailed.
export function emailOfInvitedGuest({ email, invitations }: InvitedGuest): string | undefined {
  if (!email) return undefined;
  const mailed = invitations.some(
    ({ channel, status }) => channel === "email" && status === "sent",
  );
  return mailed ? email : undefined;
}

type SummaryGuest = {
  name: string | null;
  email: string | null;
  safeId: string | null;
  // Newest first.
  invitations: ReadonlyArray<{ channel: string; status: InvitationStatus; at: Temporal.Instant }>;
};

// What the app's invitations to the guests came to as of `now`: how many guests it invited by
// e-mail and through the ERV (including ERV invitations still on their way), and who did not get
// an invitation because the newest one of a channel failed. A guest is named by name, address or
// SAFE-ID.
export function invitationSummary(
  guests: readonly SummaryGuest[],
  now: Temporal.Instant,
): { email: number; erv: number; notSent: string[] } {
  const newest = (guest: SummaryGuest, channel: string) => {
    const invitation = guest.invitations.find((candidate) => candidate.channel === channel);
    return invitation && invitationState(invitation, now);
  };
  const invited = (channel: string) =>
    guests.filter((guest) => {
      const state = newest(guest, channel);
      return state !== undefined && state !== "failed";
    }).length;
  const notSent = guests
    .filter((guest) => newest(guest, "email") === "failed" || newest(guest, "erv") === "failed")
    .map(({ name, email, safeId }) => name ?? email ?? safeId ?? "");
  return { email: invited("email"), erv: invited("erv"), notSent };
}
