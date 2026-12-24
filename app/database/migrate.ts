import { promises as fs } from "node:fs";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { sql, type Kysely } from "kysely";
import { FileMigrationProvider, Migrator } from "kysely/migration";

import { log } from "../lib/infra/logging.ts";
import { getDb } from "./database.ts";

const MIGRATION_FOLDER = fileURLToPath(new URL("./migrations", import.meta.url));

// A migration that waits longer than this for a lock fails, and the pod restarts and tries again.
// Without it, a migration waiting behind a long query would hold its own place in the lock queue,
// and every request that touches the table would wait behind it while the old pods serve traffic.
export const MIGRATION_LOCK_TIMEOUT = "5s";

// The previous release keeps serving while a new pod migrates, so every migration must work with
// that release (expand/contract, see "Migrations" in the README).
export async function migrateToLatest(
  // The defaults migrate the app's own database from its own folder.
  db: Kysely<any> = getDb(),
  migrationFolder: string = MIGRATION_FOLDER,
): Promise<void> {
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

const isExecutedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isExecutedDirectly) {
  try {
    await migrateToLatest();
  } catch (error) {
    log.error({ err: error }, "failed to migrate database to latest version");
    process.exitCode = 1;
  } finally {
    await getDb().destroy();
  }
}
