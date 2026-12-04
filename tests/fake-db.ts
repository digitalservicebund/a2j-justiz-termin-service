import {
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type CompiledQuery,
  type DatabaseConnection,
  type Driver,
  type QueryResult,
} from "kysely";

import type { Database } from "~/database/types";

// A query the code under test sent, as Postgres would get it.
export type SentQuery = { sql: string; parameters: readonly unknown[] };

// What the fake database answers to one query: rows, and how many rows a write changed.
export type FakeAnswer = { rows?: unknown[]; numAffectedRows?: bigint };

// A Kysely instance without a database, for unit tests of adapters. Every query is compiled to the
// Postgres SQL it would send and recorded in `queries`, and `answer` decides what comes back. Use it
// to check which statements an adapter sends and how it reacts to what the database answers; the
// E2E specs check the SQL against the real database.
export function fakeDb(answer: (query: SentQuery) => FakeAnswer = () => ({})) {
  const queries: SentQuery[] = [];
  const connection: DatabaseConnection = {
    async executeQuery<R>(compiled: CompiledQuery): Promise<QueryResult<R>> {
      const query = { sql: compiled.sql, parameters: compiled.parameters };
      queries.push(query);
      const { rows = [], numAffectedRows } = answer(query);
      return { rows: rows as R[], numAffectedRows };
    },
    // oxlint-disable-next-line require-yield
    async *streamQuery() {
      throw new Error("The fake database does not stream.");
    },
  };
  const driver: Driver = {
    init: async () => {},
    acquireConnection: async () => connection,
    beginTransaction: async () => {
      queries.push({ sql: "begin", parameters: [] });
    },
    commitTransaction: async () => {
      queries.push({ sql: "commit", parameters: [] });
    },
    rollbackTransaction: async () => {
      queries.push({ sql: "rollback", parameters: [] });
    },
    releaseConnection: async () => {},
    destroy: async () => {},
  };
  const db = new Kysely<Database>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (kysely) => new PostgresIntrospector(kysely),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  return { db, queries };
}
