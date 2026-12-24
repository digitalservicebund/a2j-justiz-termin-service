// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  type CompiledQuery,
  type DatabaseConnection,
  type Driver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type QueryResult,
} from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loggingMock } from "~tests/logging";

vi.mock("../lib/infra/logging.ts", () => loggingMock());

const { MIGRATION_LOCK_TIMEOUT, migrateToLatest } = await import("./migrate.ts");

// Answers every query with no rows and records its SQL with the connection it ran on.
class RecordingDriver implements Driver {
  readonly queries: Array<{ connection: number; sql: string }> = [];
  private connections = 0;

  async init() {}
  async destroy() {}
  async acquireConnection(): Promise<DatabaseConnection> {
    const connection = ++this.connections;
    const record = (sql: string) => this.queries.push({ connection, sql });
    return {
      executeQuery: async <R>(query: CompiledQuery): Promise<QueryResult<R>> => {
        record(query.sql);
        return { rows: [] };
      },
      // oxlint-disable-next-line require-yield -- never streamed by the migrator
      streamQuery: async function* () {
        throw new Error("not supported");
      },
    };
  }
  async releaseConnection() {}
  async beginTransaction(connection: DatabaseConnection) {
    await connection.executeQuery({ sql: "begin" } as CompiledQuery);
  }
  async commitTransaction(connection: DatabaseConnection) {
    await connection.executeQuery({ sql: "commit" } as CompiledQuery);
  }
  async rollbackTransaction(connection: DatabaseConnection) {
    await connection.executeQuery({ sql: "rollback" } as CompiledQuery);
  }
}

function recordingDb() {
  const driver = new RecordingDriver();
  const db = new Kysely<unknown>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (kysely) => new PostgresIntrospector(kysely),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  return { db, driver };
}

describe("migrateToLatest", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "jts-migrations-"));
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it("runs every migration on one connection with a lock timeout, and resets it afterwards", async () => {
    await writeFile(
      path.join(folder, "0001-thing.js"),
      `export async function up(db) {
        await db.schema.createTable("thing").addColumn("id", "integer").execute();
      }`,
    );
    const { db, driver } = recordingDb();

    await migrateToLatest(db, folder);

    const sqls = driver.queries.map((query) => query.sql);
    expect(sqls[0]).toBe(`set lock_timeout = '${MIGRATION_LOCK_TIMEOUT}'`);
    expect(sqls.at(-1)).toBe("reset lock_timeout");
    expect(sqls).toContain('create table "thing" ("id" integer)');
    expect(new Set(driver.queries.map((query) => query.connection))).toEqual(new Set([1]));
  });

  it("resets the lock timeout and rejects when a migration fails", async () => {
    await writeFile(
      path.join(folder, "0001-broken.js"),
      `export async function up() {
        throw new Error("broken migration");
      }`,
    );
    const { db, driver } = recordingDb();

    await expect(migrateToLatest(db, folder)).rejects.toThrow("broken migration");

    const sqls = driver.queries.map((query) => query.sql);
    expect(sqls).toContain("rollback");
    expect(sqls.at(-1)).toBe("reset lock_timeout");
  });
});
