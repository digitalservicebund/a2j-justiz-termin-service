import type { Kysely } from "kysely";

// The second factor of administrators (ADR 19). "twoFactor" and "user"."twoFactorEnabled" are the
// schema of Better Auth's two-factor plugin (version 1.7.32), with its names and defaults; the
// plugin encrypts the TOTP secret with BETTER_AUTH_SECRET. "session".second_factor_verified_at
// is the application's: when the session last proved the second factor, which the administration
// asks for. Everything is new or nullable, so the previous release keeps working.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("user")
    .addColumn("twoFactorEnabled", "boolean", (col) => col.defaultTo(false))
    .execute();

  await db.schema
    .createTable("twoFactor")
    .addColumn("id", "text", (col) => col.notNull().primaryKey())
    .addColumn("secret", "text", (col) => col.notNull())
    .addColumn("backupCodes", "text", (col) => col.notNull())
    .addColumn("userId", "text", (col) => col.notNull().references("user.id").onDelete("cascade"))
    .addColumn("verified", "boolean", (col) => col.defaultTo(true))
    .addColumn("failedVerificationCount", "integer", (col) => col.defaultTo(0))
    .addColumn("lockedUntil", "timestamptz")
    .execute();
  await db.schema.createIndex("twoFactor_secret_idx").on("twoFactor").column("secret").execute();
  await db.schema.createIndex("twoFactor_userId_idx").on("twoFactor").column("userId").execute();

  await db.schema
    .alterTable("session")
    .addColumn("second_factor_verified_at", "timestamptz")
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("session").dropColumn("second_factor_verified_at").execute();
  await db.schema.dropTable("twoFactor").execute();
  await db.schema.alterTable("user").dropColumn("twoFactorEnabled").execute();
}
