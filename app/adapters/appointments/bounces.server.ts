import type { Kysely } from "kysely";

import type { Database } from "../../database/types.ts";

// The invitation or reminder an e-mail bounce belonged to, with the ids for the audit log.
export type BouncedEmail = {
  kind: "invitation" | "reminder";
  id: string;
  participantId: string;
  appointmentId: string;
};

// Records that the e-mail with this id in its Message-ID bounced for good: its invitation or
// reminder is not delivered after all. Only an e-mail recorded as sent changes; a later bounce for
// the same mail changes nothing. Returns what it belonged to, or undefined when no invitation or
// reminder has this id (a mail of another kind, or one sent before bounces were handled).
export async function markEmailBounced(
  db: Kysely<Database>,
  messageId: string,
): Promise<BouncedEmail | undefined> {
  for (const [kind, table] of [
    ["invitation", "participant_invitation"],
    ["reminder", "participant_reminder"],
  ] as const) {
    const marked = await db
      .updateTable(table)
      .set({ status: "failed", failure: "bounced" })
      .where("correlation_id", "=", messageId)
      .where("channel", "=", "email")
      .where("status", "=", "sent")
      .returning(["id", "participant_id"])
      .executeTakeFirst();
    if (!marked) continue;
    const { appointment_id } = await db
      .selectFrom("participant")
      .select("appointment_id")
      .where("id", "=", marked.participant_id)
      .executeTakeFirstOrThrow();
    return {
      kind,
      id: marked.id,
      participantId: marked.participant_id,
      appointmentId: appointment_id,
    };
  }
  return undefined;
}
