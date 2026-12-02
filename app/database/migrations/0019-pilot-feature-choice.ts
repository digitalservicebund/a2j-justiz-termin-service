import type { Kysely } from "kysely";

// A pilot_feature row now holds the user's choice, on or off, so that a feature can be on by
// default and still be switched off. Without a row the feature's default in code applies
// (core/domain/pilot-feature.ts). Rows so far only ever meant "on".
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("pilot_feature")
    .addColumn("enabled", "boolean", (col) => col.notNull().defaultTo(true))
    .execute();
  await db.schema
    .alterTable("pilot_feature")
    .alterColumn("enabled", (col) => col.dropDefault())
    .execute();
}

// Choices to switch a feature off cannot be told apart from no choice before this migration.
export async function down(db: Kysely<any>): Promise<void> {
  await db.deleteFrom("pilot_feature").where("enabled", "=", false).execute();
  await db.schema.alterTable("pilot_feature").dropColumn("enabled").execute();
}
