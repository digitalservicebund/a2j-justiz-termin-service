import { sql, type Kysely } from "kysely";

// The administration only knows two kinds of person now: administrators and judges ("Gericht").
// The roles klaeger and beklagter are gone: parties take part through their invitation links, not
// an account. Nobody is deleted: a user who had only those roles becomes a judge.
//
// No real court works with the service yet, so every user moves to Testgericht, the court of our
// own next to GDS.Gerichte (court.ts). Their drafts move with them, as when an administrator
// changes a judge's court; sent Terminanfragen keep the court they were sent with. A domain without
// a court gets Testgericht too, so people can sign up through it.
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

  await sql`
    insert into richter (user_id, court_code)
    select id, ${TESTGERICHT} from "user"
    on conflict (user_id) do update set court_code = excluded.court_code, updated_at = now()
  `.execute(db);
  await sql`
    update appointment
    set court_code = ${TESTGERICHT}, updated_at = now()
    where status = 'draft' and court_code is distinct from ${TESTGERICHT}
  `.execute(db);

  await sql`
    update allowed_domain set court_code = ${TESTGERICHT} where court_code is null
  `.execute(db);
}

// Which roles and courts the users had before is not kept, so nothing is put back.
export async function down(): Promise<void> {}
