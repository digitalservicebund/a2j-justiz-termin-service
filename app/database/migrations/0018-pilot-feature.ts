import { sql, type Kysely } from "kysely";

// The pilot features a user switched on, one row per feature. A missing row means the feature is
// off, so new features start off without a migration. The keys are defined in code
// (core/domain/pilot-feature.ts); rows of a feature that no longer exists are ignored.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable("pilot_feature")
    .addColumn("user_id", "text", (col) => col.notNull().references("user.id").onDelete("cascade"))
    .addColumn("feature", "text", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`NOW()`))
    .addPrimaryKeyConstraint("pk_pilot_feature", ["user_id", "feature"])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("pilot_feature").execute();
}
