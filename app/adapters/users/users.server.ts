import { randomUUID } from "node:crypto";

import { sql, type Kysely } from "kysely";
import { type z } from "zod";

import { isPickableCourt } from "../../core/domain/court/court.ts";
import { NewUserSchema, rolesFrom, type UserRole } from "../../core/domain/user.ts";
import { getDb } from "../../database/database.ts";
import type { Database } from "../../database/types.ts";
import { logAudit } from "../../lib/infra/logging.ts";
import { removeSecondFactor } from "../session/second-factor-store.server.ts";
import { signupCourtOf } from "./allowed-domains.server.ts";
import { moveDrafts } from "./richter.server.ts";

export class UserManagementError extends Error {}

// The lowercased address a pending magic link was sent to. Only magic links hold JSON in
// `verification.value`: Better Auth also stores plain values there, such as a user id while it
// signs someone in for the first time. A `where` does not decide which condition Postgres checks
// first, so the cast happens inside `case`, which only reaches it for magic links.
export const magicLinkEmail = sql<
  string | null
>`case when "identifier" like 'magic-link:%' then lower("value"::jsonb ->> 'email') end`;

// The address of a new user is already taken. The page shows it under the e-mail field.
export class DuplicateEmailError extends UserManagementError {
  constructor() {
    super("Eine Person mit dieser E‑Mail-Adresse existiert bereits");
  }
}

// The court of a new user. Null gives them none.
type CourtInput = { courtCode?: string | null };

// A judge ("richter") has exactly one court, and only a judge has one; a check on the user row
// holds to the same rule (migration 0029). The pages check the fields first, so these messages are for the CLI
// and requests that bypass the form.
function checkCourt(roles: readonly UserRole[], courtCode: string | null) {
  if (courtCode !== null && !isPickableCourt(courtCode)) {
    throw new UserManagementError("Dieses Gericht gibt es nicht.");
  }
  if (courtCode === null && roles.includes("richter")) {
    throw new UserManagementError("Personen mit der Rolle Richter brauchen ein Gericht.");
  }
  if (courtCode !== null && !roles.includes("richter")) {
    throw new UserManagementError("Nur Personen mit der Rolle Richter haben ein Gericht.");
  }
}

// What the edit page of the administration changes. The address stays, as the person signs in
// with it. The court decides whether the person is a judge (rolesFrom).
export type UserChanges = { id: string; name: string; admin: boolean; courtCode: string | null };

// Changes a person's name, whether they are an administrator, and their court, which makes them a
// judge or, when it is taken away, no longer one. Their Terminanfragen and settings stay. Nobody
// can take the role admin from themselves, so the administration always has someone. The roles
// are read from the database on every request, so the change applies at the person's next one.
export async function updateUser(db: Kysely<Database>, actorId: string, changes: UserChanges) {
  const { id, admin, courtCode } = changes;
  const name = NewUserSchema.shape.name.parse(changes.name);
  const roles = rolesFrom({ admin, courtCode });
  if (id === actorId && !admin) {
    throw new UserManagementError("Sie können sich die Rolle Admin nicht selbst entziehen.");
  }
  if (roles.length === 0) {
    throw new UserManagementError("Eine Person braucht ein Gericht oder die Rolle Admin.");
  }
  checkCourt(roles, courtCode);
  const { court, factorRemoved } = await db.transaction().execute(async (trx) => {
    const before = await trx
      .selectFrom("user")
      .select(["court_code", "roles"])
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();
    if (!before) throw new UserManagementError("Benutzer nicht gefunden.");
    // Roles and court change in one statement, as the check on the row allows no step between.
    await trx
      .updateTable("user")
      .set({ name, roles, court_code: courtCode, updatedAt: new Date() })
      .where("id", "=", id)
      .execute();
    // Someone who is no longer an administrator keeps no second factor (ADR 19). Made an
    // administrator again, they set up a new one.
    const factorRemoved =
      before.roles.includes("admin") && !admin ? await removeSecondFactor(trx, id) : false;
    const previous = before.court_code;
    if (courtCode === previous) return { court: undefined, factorRemoved };
    const movedDrafts = courtCode === null ? 0 : await moveDrafts(trx, id, courtCode);
    return { court: { previous, movedDrafts }, factorRemoved };
  });
  logAudit("user.updated", { actorId, userId: id, roles: roles.join(",") });
  if (factorRemoved) {
    logAudit("auth.second-factor-reset", { actorId, userId: id, reason: "role-removed" });
  }
  if (court) {
    logAudit("user.court-changed", {
      actorId,
      userId: id,
      ...(court.previous === null ? {} : { previousCourtCode: court.previous }),
      ...(courtCode === null ? {} : { courtCode }),
      movedDrafts: court.movedDrafts,
    });
  }
}

// The person as the edit page shows them, or undefined for an unknown id.
export function findUser(db: Kysely<Database>, id: string) {
  return db
    .selectFrom("user")
    .select(["user.id", "user.name", "user.email", "user.roles", "user.court_code as courtCode"])
    .where("user.id", "=", id)
    .executeTakeFirst();
}

export async function insertUser(
  db: Kysely<Database>,
  actorId: string,
  input: z.infer<typeof NewUserSchema> & CourtInput,
) {
  const user = NewUserSchema.parse(input);
  const courtCode = input.courtCode ?? null;
  checkCourt(user.roles, courtCode);
  const result = await db
    .insertInto("user")
    .values({ ...user, court_code: courtCode, id: randomUUID(), emailVerified: false })
    .onConflict((conflict) => conflict.column("email").doNothing())
    .returning(["id", "name", "email", "roles"])
    .executeTakeFirst();
  if (!result) throw new DuplicateEmailError();
  logAudit("user.created", {
    actorId,
    userId: result.id,
    ...(courtCode === null ? {} : { courtCode }),
  });
  return result;
}

// The id of the account with this address, or undefined if there is none.
export async function findUserIdByEmail(
  db: Kysely<Database>,
  email: string,
): Promise<string | undefined> {
  const user = await db
    .selectFrom("user")
    .select("id")
    .where("email", "=", email.trim().toLowerCase())
    .executeTakeFirst();
  return user?.id;
}

// Provisioned users and addresses on a domain that new users can sign up through may request a
// login link. A domain without a court lets nobody sign up, so it is treated like any other domain.
export async function canSignIn(db: Kysely<Database>, email: string) {
  return (
    (await findUserIdByEmail(db, email)) !== undefined ||
    (await signupCourtOf(db, email.trim().toLowerCase())) !== null
  );
}

export function listUsers() {
  return getDb()
    .selectFrom("user")
    .select(["user.id", "user.name", "user.email", "user.roles", "user.court_code as courtCode"])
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
  await db.deleteFrom("verification").where(magicLinkEmail, "=", user.email).execute();
  logAudit("user.deleted", { actorId, userId: id });
}
