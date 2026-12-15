import { randomUUID } from "node:crypto";

import { sql } from "kysely";

import { up } from "../app/database/migrations/0028-testgericht.ts";
import { expect, test } from "./fixtures.ts";

// Thrown to roll the migration back: it changes every user and domain, and the other tests that run
// at the same time must not see that.
class Rollback extends Error {}

const id = () => randomUUID();
const email = (key: string) => `e2e-${key}-${randomUUID()}@example.com`;

test("migration 0028 keeps every user, drops the party roles and moves everyone to Testgericht", async ({
  db,
}) => {
  const ids = { party: id(), adminParty: id(), judge: id() };
  const domains = {
    without: `e2e-${randomUUID()}.example.com`,
    with: `e2e-${randomUUID()}.example.com`,
  };

  await expect(
    db.transaction().execute(async (trx) => {
      // The roles klaeger and beklagter are gone from the type, so the rows are written in SQL.
      const insertUser = (userId: string, roles: string[]) =>
        sql`
          insert into "user" (id, name, email, "emailVerified", roles)
          values (${userId}, 'E2E user', ${email(userId)}, false, ${roles}::text[])
        `.execute(trx);
      await insertUser(ids.party, ["klaeger"]);
      await insertUser(ids.adminParty, ["admin", "beklagter"]);
      await insertUser(ids.judge, ["richter"]);
      await trx.insertInto("richter").values({ user_id: ids.judge, court_code: "B2402" }).execute();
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
        .leftJoin("richter", "richter.user_id", "user.id")
        .select(["user.id", "user.roles", "richter.court_code"])
        .where("user.id", "in", Object.values(ids))
        .execute();
      expect(Object.fromEntries(users.map(({ id: userId, ...rest }) => [userId, rest]))).toEqual({
        [ids.party]: { roles: ["richter"], court_code: "F-TEST" },
        [ids.adminParty]: { roles: ["admin"], court_code: "F-TEST" },
        [ids.judge]: { roles: ["richter"], court_code: "F-TEST" },
      });
      const appointments = await trx
        .selectFrom("appointment")
        .select(["id", "court_code"])
        .where("id", "in", [draft.id, sent.id])
        .execute();
      expect(Object.fromEntries(appointments.map((row) => [row.id, row.court_code]))).toEqual({
        [draft.id]: "F-TEST",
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
      // Running it again changes nothing more.
      await up(trx);
      expect(
        await trx
          .selectFrom("user")
          .select("roles")
          .where("id", "=", ids.adminParty)
          .executeTakeFirstOrThrow(),
      ).toEqual({ roles: ["admin"] });
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);

  expect(
    await db.selectFrom("user").select("id").where("id", "in", Object.values(ids)).execute(),
  ).toEqual([]);
});
