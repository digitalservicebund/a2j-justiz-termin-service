import { randomUUID } from "node:crypto";

import { sql, type Transaction } from "kysely";

import { down, up } from "../app/database/migrations/0029-testgericht.ts";
import type { Database } from "../app/database/types.ts";
import { expect, test } from "./fixtures.ts";

// Thrown to roll the migration back: it changes the tables of every user and domain, and the other
// tests that run at the same time must not see that.
class Rollback extends Error {}

const id = () => randomUUID();
const email = (key: string) => `e2e-${key}-${randomUUID()}@example.com`;

// Expects the database to refuse the change, and undoes it either way.
async function expectRefused(trx: Transaction<Database>, change: () => Promise<unknown>) {
  await sql`savepoint refused`.execute(trx);
  try {
    await expect(change()).rejects.toThrow(/user_judge_has_court/);
  } finally {
    await sql`rollback to savepoint refused`.execute(trx);
  }
}

test("migration 0029 keeps every user and their court, makes the administrators judges and gives the judges without a court Testgericht", async ({
  db,
  ownerDb,
}) => {
  const ids = {
    party: id(),
    adminParty: id(),
    judge: id(),
    adminAtCourt: id(),
    adminWithoutRow: id(),
    noCourt: id(),
  };
  const domains = {
    without: `e2e-${randomUUID()}.example.com`,
    with: `e2e-${randomUUID()}.example.com`,
  };

  await expect(
    // As the owner: the steps of a migration change the schema.
    ownerDb.transaction().execute(async (trx) => {
      // The database has the migration already: take it back to the tables from before. The locks
      // are taken at once and in one order, so the tests that run at the same time wait instead of
      // running into a deadlock with it.
      await sql`lock table "user", richter, appointment, allowed_domain in access exclusive mode`.execute(
        trx,
      );
      await down(trx);
      // The roles klaeger and beklagter and the court of the judge settings are gone from the
      // types, so the rows are written in SQL.
      const insertUser = (userId: string, roles: string[]) =>
        sql`
          insert into "user" (id, name, email, "emailVerified", roles)
          values (${userId}, 'E2E user', ${email(userId)}, false, ${roles}::text[])
        `.execute(trx);
      await insertUser(ids.party, ["klaeger"]);
      await insertUser(ids.adminParty, ["admin", "beklagter"]);
      await insertUser(ids.judge, ["richter"]);
      await insertUser(ids.adminAtCourt, ["admin"]);
      await insertUser(ids.adminWithoutRow, ["admin"]);
      await insertUser(ids.noCourt, ["richter"]);
      // A judge who has saved settings before getting a court has a row without one.
      await sql`
        insert into richter (user_id, court_code)
        values (${ids.judge}, 'B2402'), (${ids.adminAtCourt}, 'D2000'), (${ids.noCourt}, null)
      `.execute(trx);
      const appointment = (status: "draft" | "open") =>
        trx
          .insertInto("appointment")
          .values({ user_id: ids.judge, aktenzeichen: "574 C 1/26", status, court_code: "B2402" })
          .returning("id")
          .executeTakeFirstOrThrow();
      const draft = await appointment("draft");
      const sent = await appointment("open");
      await trx
        .insertInto("allowed_domain")
        .values([
          { domain: domains.without, court_code: null },
          { domain: domains.with, court_code: "D2000" },
        ])
        .execute();

      await up(trx);

      const users = await trx
        .selectFrom("user")
        .select(["id", "roles", "court_code"])
        .where("id", "in", Object.values(ids))
        .execute();
      expect(Object.fromEntries(users.map(({ id: userId, ...rest }) => [userId, rest]))).toEqual({
        [ids.party]: { roles: ["richter"], court_code: "F-TEST" },
        [ids.adminParty]: { roles: ["admin", "richter"], court_code: "F-TEST" },
        [ids.judge]: { roles: ["richter"], court_code: "B2402" },
        [ids.adminAtCourt]: { roles: ["admin", "richter"], court_code: "D2000" },
        [ids.adminWithoutRow]: { roles: ["admin", "richter"], court_code: "F-TEST" },
        [ids.noCourt]: { roles: ["richter"], court_code: "F-TEST" },
      });
      const appointments = await trx
        .selectFrom("appointment")
        .select(["id", "court_code"])
        .where("id", "in", [draft.id, sent.id])
        .execute();
      expect(Object.fromEntries(appointments.map((row) => [row.id, row.court_code]))).toEqual({
        // The judge keeps their court, so their Terminanfragen keep theirs too.
        [draft.id]: "B2402",
        [sent.id]: "B2402",
      });
      const allowed = await trx
        .selectFrom("allowed_domain")
        .select(["domain", "court_code"])
        .where("domain", "in", Object.values(domains))
        .execute();
      expect(Object.fromEntries(allowed.map((row) => [row.domain, row.court_code]))).toEqual({
        [domains.without]: "F-TEST",
        [domains.with]: "D2000",
      });

      // The administrators made judges count as set up, as they used the app without the setup.
      const setUp = await trx
        .selectFrom("richter")
        .select(["user_id", "setup_completed_at"])
        .where("user_id", "in", [ids.adminParty, ids.adminAtCourt, ids.judge])
        .execute();
      expect(
        Object.fromEntries(setUp.map((row) => [row.user_id, row.setup_completed_at !== null])),
      ).toEqual({ [ids.adminParty]: true, [ids.adminAtCourt]: true, [ids.judge]: false });

      // From now on the database refuses a judge without a court, and a court without a judge,
      // also when a user is written.
      await expectRefused(trx, () =>
        trx.updateTable("user").set({ court_code: null }).where("id", "=", ids.judge).execute(),
      );
      await expectRefused(trx, () =>
        trx
          .updateTable("user")
          .set({ roles: ["admin"] })
          .where("id", "=", ids.judge)
          .execute(),
      );
      await expectRefused(trx, () =>
        trx
          .insertInto("user")
          .values({
            id: id(),
            name: "",
            email: email("new"),
            emailVerified: false,
            roles: ["richter"],
          })
          .execute(),
      );
      await expectRefused(trx, () =>
        trx
          .insertInto("user")
          .values({
            id: id(),
            name: "",
            email: email("new"),
            emailVerified: false,
            roles: ["admin"],
            court_code: "B2402",
          })
          .execute(),
      );
      // Taking role and court away together is fine.
      await trx
        .updateTable("user")
        .set({ roles: ["admin"], court_code: null })
        .where("id", "=", ids.adminAtCourt)
        .execute();

      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);

  expect(
    await db.selectFrom("user").select("id").where("id", "in", Object.values(ids)).execute(),
  ).toEqual([]);
});
