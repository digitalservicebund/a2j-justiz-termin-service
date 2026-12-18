import { randomUUID } from "node:crypto";

import { sql, type Kysely } from "kysely";
import { type z } from "zod";

import { isPickableCourt, TESTGERICHT } from "../../core/domain/court/court.ts";
import { NewUserSchema, type UserRole } from "../../core/domain/user.ts";
import { getDb } from "../../database/database.ts";
import type { Database } from "../../database/types.ts";
import { logAudit } from "../../lib/infra/logging.ts";
import { signupCourtOf } from "./allowed-domains.server.ts";
import { setCourt } from "./richter.server.ts";

export class UserManagementError extends Error {}

// The address of a new user is already taken. The page shows it under the e-mail field.
export class DuplicateEmailError extends UserManagementError {
  constructor() {
    super("Eine Person mit dieser E‑Mail-Adresse existiert bereits");
  }
}

// The court a user is given or changed to. Null leaves it as it is, or gives a new user none.
type CourtInput = { courtCode?: string | null };

// Users with the role richter need a court. Administrators always have Testgericht. The pages check the field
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
  const courtCode = user.roles.includes("admin") ? TESTGERICHT.code : (input.courtCode ?? null);
  checkCourt(user.roles, courtCode);
  const result = await db.transaction().execute(async (trx) => {
    const created = await trx
      .insertInto("user")
      .values({ ...user, id: randomUUID(), emailVerified: false })
      .onConflict((conflict) => conflict.column("email").doNothing())
      .returning(["id", "name", "email", "roles"])
      .executeTakeFirst();
    if (!created) throw new DuplicateEmailError();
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
