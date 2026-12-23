import { sql, type Kysely } from "kysely";

// Counters for the rate limits of the sign-in (ADR 16). Both are UNLOGGED: Postgres writes no WAL
// for them and empties them after a crash or a failover, which only resets the counters.
//
// "rateLimit" is Better Auth's table for its limits per IP address and path (auth.server.ts),
// with its column names. magic_link_throttle counts the magic links per e-mail address
// (magic-link-throttle.server.ts); it holds an HMAC of the address, not the address.
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create unlogged table "rateLimit" (
      "id" text primary key,
      "key" text not null unique,
      "count" integer not null,
      "lastRequest" bigint not null
    )
  `.execute(db);
  await sql`
    create unlogged table magic_link_throttle (
      key text primary key,
      count integer not null,
      window_start timestamptz not null
    )
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("magic_link_throttle").execute();
  await db.schema.dropTable("rateLimit").execute();
}
