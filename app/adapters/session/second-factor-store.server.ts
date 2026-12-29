import type { Kysely } from "kysely";

import type { Database } from "../../database/types.ts";
import { logAudit } from "../../lib/infra/logging.ts";

// What the database knows about the second factors of administrators (ADR 19). Kept apart from
// second-factor.server.ts, which calls Better Auth, so that the CLI scripts can use it in plain Node.

// Whether the user has a confirmed factor, and whether this session proved it.
export type SecondFactorState = { enrolled: boolean; verified: boolean };

export async function secondFactorState(
  db: Kysely<Database>,
  userId: string,
  sessionId: string,
): Promise<SecondFactorState> {
  const row = await db
    .selectFrom("session")
    .leftJoin("twoFactor", (join) =>
      join.onRef("twoFactor.userId", "=", "session.userId").on("twoFactor.verified", "=", true),
    )
    .select(["session.second_factor_verified_at as verifiedAt", "twoFactor.id as factorId"])
    .where("session.id", "=", sessionId)
    .where("session.userId", "=", userId)
    .executeTakeFirst();
  const enrolled = Boolean(row?.factorId);
  return { enrolled, verified: enrolled && row?.verifiedAt != null };
}

// Removes a user's factor and ends what their sessions proved with it. They set up a new one at
// their next visit to the administration. Used when another administrator resets it, when the
// role admin is taken away, and by the CLI.
export async function removeSecondFactor(db: Kysely<Database>, userId: string): Promise<boolean> {
  const removed = await db
    .deleteFrom("twoFactor")
    .where("userId", "=", userId)
    .returning("id")
    .executeTakeFirst();
  await db.updateTable("user").set({ twoFactorEnabled: false }).where("id", "=", userId).execute();
  await db
    .updateTable("session")
    .set({ second_factor_verified_at: null })
    .where("userId", "=", userId)
    .execute();
  return removed !== undefined;
}

// Why a factor was removed, for the audit log.
type ResetReason = "admin" | "role-removed" | "cli";

// Removes the factor of another user and records who did it and why. Nobody resets their own: an
// administrator who lost theirs asks another one, or an operator uses the CLI.
export async function resetSecondFactor(
  db: Kysely<Database>,
  actorId: string,
  userId: string,
  reason: ResetReason,
): Promise<void> {
  if (actorId === userId) throw new Error("nobody resets their own second factor");
  if (await removeSecondFactor(db, userId)) {
    logAudit("auth.second-factor-reset", { actorId, userId, reason });
  }
}

// Whether the user has confirmed a factor, for the edit page of the administration.
export async function hasSecondFactor(db: Kysely<Database>, userId: string): Promise<boolean> {
  const row = await db
    .selectFrom("twoFactor")
    .select("id")
    .where("userId", "=", userId)
    .where("verified", "=", true)
    .executeTakeFirst();
  return row !== undefined;
}
