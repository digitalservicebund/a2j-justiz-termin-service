import { randomUUID } from "node:crypto";

import { sql, type Kysely } from "kysely";
import { z } from "zod";

import { isPickableCourt } from "../../core/domain/court/court.ts";
import { NewUserSchema, type UserRole } from "../../core/domain/user.ts";
import { getDb } from "../../database/database.ts";
import type { Database } from "../../database/types.ts";
import { logAudit } from "../../lib/infra/logging.ts";
import { signupCourtOf } from "./allowed-domains.server.ts";
import { getCourt, setCourt } from "./richter.server.ts";

export class UserManagementError extends Error {}

export const UpdateUserSchema = NewUserSchema.omit({ email: true }).extend({
  id: z.string().min(1),
});

// The court a user is given or changed to. Null leaves it as it is, or gives a new user none.
type CourtInput = { courtCode?: string | null };

// Users with the role richter need a court; anyone else may have one. The pages check the field
// first, so these messages are for the CLI and requests that bypass the form.
function checkCourt(roles: readonly UserRole[], courtCode: string | null) {
  if (courtCode !== null && !isPickableCourt(courtCode)) {
    throw new UserManagementError("Dieses Gericht gibt es nicht.");
  }
  if (courtCode === null && roles.includes("richter")) {
    throw new UserManagementError("Personen mit der Rolle Richter brauchen ein Gericht.");
  }
}

export async function insertUser(
  db: Kysely<Database>,
  actorId: string,
  input: z.infer<typeof NewUserSchema> & CourtInput,
) {
  const user = NewUserSchema.parse(input);
  const courtCode = input.courtCode ?? null;
  checkCourt(user.roles, courtCode);
  const result = await db.transaction().execute(async (trx) => {
    const created = await trx
      .insertInto("user")
      .values({ ...user, id: randomUUID(), emailVerified: false })
      .onConflict((conflict) => conflict.column("email").doNothing())
      .returning(["id", "name", "email", "roles"])
      .executeTakeFirst();
    if (!created) throw new UserManagementError("Diese E‑Mail-Adresse ist bereits hinterlegt.");
    if (courtCode !== null) await setCourt(trx, created.id, courtCode);
    return created;
  });
  logAudit("user.created", {
    actorId,
    userId: result.id,
    ...(courtCode === null ? {} : { courtCode }),
  });
  return result;
}

// One user with the court, for the page that edits the user.
export async function getUser(db: Kysely<Database>, id: string) {
  return db
    .selectFrom("user")
    .leftJoin("richter", "richter.user_id", "user.id")
    .select(["user.id", "user.name", "user.email", "user.roles", "richter.court_code as courtCode"])
    .where("user.id", "=", id)
    .executeTakeFirst();
}

export async function userExists(db: Kysely<Database>, email: string) {
  const user = await db
    .selectFrom("user")
    .select("id")
    .where("email", "=", email.trim().toLowerCase())
    .executeTakeFirst();
  return user !== undefined;
}

// Provisioned users and addresses on a domain that new users can sign up through may request a
// login link. A domain without a court lets nobody sign up, so it is treated like any other domain.
export async function canSignIn(db: Kysely<Database>, email: string) {
  return (
    (await userExists(db, email)) || (await signupCourtOf(db, email.trim().toLowerCase())) !== null
  );
}

export function listUsers() {
  return getDb()
    .selectFrom("user")
    .leftJoin("richter", "richter.user_id", "user.id")
    .select(["user.id", "user.name", "user.email", "user.roles", "richter.court_code as courtCode"])
    .orderBy("user.email")
    .execute();
}

export async function updateUser(
  db: Kysely<Database>,
  actorId: string,
  input: z.infer<typeof UpdateUserSchema> & CourtInput,
) {
  const { id, ...changes } = UpdateUserSchema.parse(input);
  const courtCode = input.courtCode ?? null;
  if (id === actorId && !changes.roles.includes("admin")) {
    throw new UserManagementError("Sie können Ihre eigenen Administratorrechte nicht entfernen.");
  }
  const court = await db.transaction().execute(async (trx) => {
    const result = await trx
      .updateTable("user")
      .set({ ...changes, updatedAt: new Date() })
      .where("id", "=", id)
      .returning("id")
      .executeTakeFirst();
    if (!result) throw new UserManagementError("Benutzer nicht gefunden.");
    // Without a new court the user keeps the one they have, also when the role richter is taken
    // away, so it is back when the role is given again.
    const current = await getCourt(trx, id);
    checkCourt(changes.roles, courtCode ?? current);
    if (courtCode === null || courtCode === current) return undefined;
    return setCourt(trx, id, courtCode);
  });
  await db.deleteFrom("session").where("userId", "=", id).execute();
  logAudit("user.updated", { actorId, userId: id });
  if (court && courtCode !== null) {
    logAudit("user.court-changed", {
      actorId,
      userId: id,
      ...(court.previous === null ? {} : { previousCourtCode: court.previous }),
      courtCode,
      movedDrafts: court.movedDrafts,
    });
  }
}

export async function deleteUser(db: Kysely<Database>, actorId: string, id: string) {
  if (id === actorId) {
    throw new UserManagementError("Sie können Ihren eigenen Benutzer nicht löschen.");
  }
  const user = await db
    .deleteFrom("user")
    .where("id", "=", id)
    .returning("email")
    .executeTakeFirst();
  if (!user) throw new UserManagementError("Benutzer nicht gefunden.");
  // Pending links belong to an email address, not a user ID. Remove them so
  // re-adding the same address cannot reactivate a previously issued link.
  await db
    .deleteFrom("verification")
    .where("identifier", "like", "magic-link:%")
    .where(sql<string>`lower("value"::jsonb ->> 'email')`, "=", user.email)
    .execute();
  logAudit("user.deleted", { actorId, userId: id });
}
