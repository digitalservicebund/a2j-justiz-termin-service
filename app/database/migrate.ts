import { promises as fs } from "node:fs";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { Kysely, PostgresDialect, sql } from "kysely";
import { FileMigrationProvider, Migrator } from "kysely/migration";
import { Pool } from "pg";

import { log } from "../lib/infra/logging.ts";
import { getMigrationDBConfig } from "./config.ts";
import { dbPoolConfig } from "./pool.ts";
import type { Database } from "./types.ts";

const MIGRATION_FOLDER = fileURLToPath(new URL("./migrations", import.meta.url));

// A migration that waits longer than this for a lock fails, and the pod restarts and tries again.
// Without it, a migration waiting behind a long query would hold its own place in the lock queue,
// and every request that touches the table would wait behind it while the old pods serve traffic.
export const MIGRATION_LOCK_TIMEOUT = "5s";

// The previous release keeps serving while a new pod migrates, so every migration must work with
// that release (expand/contract, see "Migrations" in the README).
// A connection as the owner jts, which may change the schema. The app itself connects as the
// runtime user jts_app (getDb). The caller destroys it.
export function createOwnerDb(): Kysely<Database> {
  return new Kysely<Database>({
    dialect: new PostgresDialect({
      pool: new Pool({ ...getMigrationDBConfig(), ...dbPoolConfig, max: 1 }),
    }),
  });
}

// Without a db, it connects as the owner and disconnects again afterwards.
export async function migrateToLatest(
  db?: Kysely<any>,
  migrationFolder: string = MIGRATION_FOLDER,
): Promise<void> {
  if (!db) {
    const ownerDb = createOwnerDb();
    try {
      await migrateToLatest(ownerDb, migrationFolder);
    } finally {
      await ownerDb.destroy();
    }
    return;
  }

  // One connection, so the lock timeout applies to every statement of the migrations. It is reset
  // before the connection goes back to the pool.
  const { error, results } = await db.connection().execute(async (connection) => {
    await sql`set lock_timeout = ${sql.lit(MIGRATION_LOCK_TIMEOUT)}`.execute(connection);
    try {
      const migrator = new Migrator({
        db: connection,
        provider: new FileMigrationProvider({ fs, path, migrationFolder }),
      });
      return await migrator.migrateToLatest();
    } finally {
      await sql`reset lock_timeout`.execute(connection);
    }
  });

  results?.forEach((it) => {
    if (it.status === "Success") {
      log.info({ migration: it.migrationName }, "migration executed");
    } else if (it.status === "Error") {
      log.error({ migration: it.migrationName }, "migration failed");
    }
  });

  if (error) {
    throw error;
  }
}

// For the server and the admin scripts. Deployments that migrate in a separate job before the
// rollout set MIGRATE_ON_STARTUP=false: their app containers have no owner credentials.
export async function migrateOnStartup(): Promise<void> {
  if (process.env.MIGRATE_ON_STARTUP !== "false") {
    await migrateToLatest();
  }
}

const isExecutedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isExecutedDirectly) {
  try {
    await migrateToLatest();
  } catch (error) {
    log.error({ err: error }, "failed to migrate database to latest version");
    process.exitCode = 1;
  }
}
