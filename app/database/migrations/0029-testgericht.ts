import { sql, type Kysely } from "kysely";

// The administration only knows two roles now, and they are independent: an administrator
// ("admin") manages people and domains, a judge ("richter") makes Terminanfragen. A user can have
// both. The roles klaeger and beklagter are gone: parties take part through their invitation
// links, not an account. Nobody is deleted: a user who had only those roles becomes a judge.
//
// Until now an administrator could do whatever a judge does, without the setup (Einrichtung) that
// judges go through. So that nobody loses a page or is stopped at their next sign-in, every
// administrator becomes a judge too, with the setup counted as done.
//
// A judge has exactly one court, and only a judge has one. The court moves from the table of judge
// settings (richter) to the user, next to the roles, so a check on the row can hold to that rule:
// on every insert and every update, also when a user signs up through a domain and gets its court
// in the same insert (auth.server.ts). Every judge without a court gets Testgericht, the court of
// our own next to GDS.Gerichte (court.ts). A judge who has a court keeps it, and so do their
// Terminanfragen. A domain without a court gets Testgericht too, so people can sign up through it.
//
// The code is written out here: a migration must not change when court.ts does.
const TESTGERICHT = "F-TEST";

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    update "user"
    set roles = array_remove(array_remove(roles, 'klaeger'), 'beklagter'),
        "updatedAt" = now()
    where roles && array['klaeger', 'beklagter']::text[]
  `.execute(db);
  await sql`
    update "user"
    set roles = array['richter']::text[], "updatedAt" = now()
    where cardinality(roles) = 0
  `.execute(db);
  const madeJudges = await sql<{ id: string }>`
    update "user"
    set roles = array_append(roles, 'richter'), "updatedAt" = now()
    where 'admin' = any(roles) and not 'richter' = any(roles)
    returning id
  `.execute(db);
  const adminIds = madeJudges.rows.map(({ id }) => id);
  if (adminIds.length > 0) {
    await sql`
      insert into richter (user_id, setup_completed_at)
      select id, now() from unnest(${adminIds}::text[]) as id
      on conflict (user_id) do update
      set setup_completed_at = coalesce(richter.setup_completed_at, now()), updated_at = now()
    `.execute(db);
  }

  await sql`alter table "user" add column court_code text`.execute(db);
  await sql`
    update "user" set court_code = richter.court_code
    from richter
    where richter.user_id = "user".id and 'richter' = any("user".roles)
  `.execute(db);
  await sql`
    update "user" set court_code = ${TESTGERICHT}
    where 'richter' = any(roles) and court_code is null
  `.execute(db);
  // A draft takes the court of its judge when it is saved; one saved while its judge had none takes
  // it now. Sent Terminanfragen keep the court they were sent with.
  await sql`
    update appointment set court_code = "user".court_code, updated_at = now()
    from "user"
    where appointment.user_id = "user".id and appointment.status = 'draft'
      and appointment.court_code is null and "user".court_code is not null
  `.execute(db);
  await sql`alter table richter drop column court_code`.execute(db);
  await sql`
    alter table "user" add constraint user_judge_has_court
    check (('richter' = any(roles)) = (court_code is not null))
  `.execute(db);

  await sql`
    update allowed_domain set court_code = ${TESTGERICHT} where court_code is null
  `.execute(db);
}

// Puts the court back with the judge settings. Which roles the users had, and which of them had no
// court, is not kept, so the roles stay as they are.
export async function down(db: Kysely<any>): Promise<void> {
  await sql`alter table "user" drop constraint user_judge_has_court`.execute(db);
  await sql`alter table richter add column court_code text`.execute(db);
  await sql`
    insert into richter (user_id, court_code)
    select id, court_code from "user" where court_code is not null
    on conflict (user_id) do update set court_code = excluded.court_code
  `.execute(db);
  await sql`alter table "user" drop column court_code`.execute(db);
}
