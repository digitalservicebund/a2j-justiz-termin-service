import { sql, type Kysely } from "kysely";

// The app connects as jts_app, which may only read and write data, while the migrations run as the
// owner jts (see "Database users" in the README). jts_app gets the data rights on every table and
// sequence, and by default on those that later migrations create; the migrator's own tables stay
// out of its reach.
//
// On STACKIT, Terraform creates the role and jts may not create roles, so a missing role fails the
// migration. Locally and in CI the owner is a superuser and creates it, with the password from
// .env.defaults.
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    do $$
    begin
      if not exists (select from pg_roles where rolname = 'jts_app') then
        if (select rolsuper or rolcreaterole from pg_roles where rolname = current_user) then
          create role jts_app login password 'jts_app';
        else
          raise exception 'role jts_app is missing: create it with Terraform first';
        end if;
      end if;
    end
    $$
  `.execute(db);

  await sql`grant usage on schema public to jts_app`.execute(db);
  await sql`grant select, insert, update, delete on all tables in schema public to jts_app`.execute(
    db,
  );
  await sql`grant usage, select on all sequences in schema public to jts_app`.execute(db);
  await sql`revoke all on kysely_migration, kysely_migration_lock from jts_app`.execute(db);

  // Tables and sequences that later migrations create as jts.
  await sql`
    alter default privileges in schema public
    grant select, insert, update, delete on tables to jts_app
  `.execute(db);
  await sql`
    alter default privileges in schema public grant usage, select on sequences to jts_app
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    alter default privileges in schema public revoke usage, select on sequences from jts_app
  `.execute(db);
  await sql`
    alter default privileges in schema public
    revoke select, insert, update, delete on tables from jts_app
  `.execute(db);
  await sql`revoke usage, select on all sequences in schema public from jts_app`.execute(db);
  await sql`revoke all on all tables in schema public from jts_app`.execute(db);
  await sql`revoke usage on schema public from jts_app`.execute(db);
}
