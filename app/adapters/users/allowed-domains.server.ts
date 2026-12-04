import type { Kysely } from "kysely";

import { AllowedDomainSchema, emailDomain } from "../../core/domain/allowed-domain.ts";
import { isPickableCourt } from "../../core/domain/court/court.ts";
import type { Database } from "../../database/types.ts";
import { logAudit } from "../../lib/infra/logging.ts";

export class AllowedDomainError extends Error {}

// The pages check the court first, so this message is for the CLI and requests that bypass the form.
function checkCourt(courtCode: string) {
  if (!isPickableCourt(courtCode)) throw new AllowedDomainError("Dieses Gericht gibt es nicht.");
}

export function listAllowedDomains(db: Kysely<Database>) {
  return db
    .selectFrom("allowed_domain")
    .select(["domain", "court_code as courtCode"])
    .orderBy("domain")
    .execute();
}

export function getAllowedDomain(db: Kysely<Database>, input: string) {
  const domain = AllowedDomainSchema.parse(input);
  return db
    .selectFrom("allowed_domain")
    .select(["domain", "court_code as courtCode"])
    .where("domain", "=", domain)
    .executeTakeFirst();
}

export async function insertAllowedDomain(
  db: Kysely<Database>,
  actorId: string,
  input: { domain: string; courtCode: string },
) {
  const domain = AllowedDomainSchema.parse(input.domain);
  checkCourt(input.courtCode);
  const result = await db
    .insertInto("allowed_domain")
    .values({ domain, court_code: input.courtCode })
    .onConflict((conflict) => conflict.column("domain").doNothing())
    .returning(["domain", "court_code as courtCode"])
    .executeTakeFirst();
  if (!result) throw new AllowedDomainError("Diese Domain ist bereits freigegeben.");
  logAudit("allowed-domain.added", { actorId, domain: result.domain, courtCode: input.courtCode });
  return result;
}

// Changes the court that new users of the domain get. Users who already signed up keep theirs.
export async function setAllowedDomainCourt(
  db: Kysely<Database>,
  actorId: string,
  input: { domain: string; courtCode: string },
) {
  const domain = AllowedDomainSchema.parse(input.domain);
  checkCourt(input.courtCode);
  const previous = await db.transaction().execute(async (trx) => {
    const row = await trx
      .selectFrom("allowed_domain")
      .select("court_code")
      .where("domain", "=", domain)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw new AllowedDomainError("Domain nicht gefunden.");
    await trx
      .updateTable("allowed_domain")
      .set({ court_code: input.courtCode })
      .where("domain", "=", domain)
      .execute();
    return row.court_code;
  });
  if (previous === input.courtCode) return;
  logAudit("allowed-domain.court-changed", {
    actorId,
    domain,
    ...(previous === null ? {} : { previousCourtCode: previous }),
    courtCode: input.courtCode,
  });
}

export async function deleteAllowedDomain(db: Kysely<Database>, actorId: string, input: string) {
  const domain = AllowedDomainSchema.parse(input);
  const result = await db
    .deleteFrom("allowed_domain")
    .where("domain", "=", domain)
    .returning("domain")
    .executeTakeFirst();
  if (!result) throw new AllowedDomainError("Domain nicht gefunden.");
  logAudit("allowed-domain.removed", { actorId, domain });
}

// The court of the address's domain, which a user who signs up through it gets. Null when the
// domain is not allowed or has no court; then nobody can sign up through it.
export async function signupCourtOf(db: Kysely<Database>, email: string): Promise<string | null> {
  const row = await db
    .selectFrom("allowed_domain")
    .select("court_code")
    .where("domain", "=", emailDomain(email))
    .executeTakeFirst();
  return row?.court_code ?? null;
}

// Gives a user who just signed up the court of their domain. Reads it in the same statement, so a
// court changed in between is the one the user gets.
export async function assignSignupCourt(db: Kysely<Database>, userId: string, email: string) {
  const row = await db
    .insertInto("richter")
    .columns(["user_id", "court_code"])
    .expression((eb) =>
      eb
        .selectFrom("allowed_domain")
        .select((sb) => [sb.val(userId).as("user_id"), "court_code"])
        .where("domain", "=", emailDomain(email))
        .where("court_code", "is not", null),
    )
    .onConflict((oc) => oc.column("user_id").doNothing())
    .returning("court_code")
    .executeTakeFirst();
  return row?.court_code ?? null;
}
