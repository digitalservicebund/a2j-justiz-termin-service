import { Pool, types } from "pg";

import { log } from "../lib/infra/logging.ts";
import { getDBConfig } from "./config.ts";

const dbPoolConfig = {
  max: 10,
  connectionTimeoutMillis: 2000,
  idleTimeoutMillis: 30000,
  maxUses: 7500,
  statement_timeout: 10000,
} as const;

// The OID of Postgres' `date`. pg turns a date into a Date at local midnight of the server, which
// moves it to another day in any other time zone. A date is a calendar day without a time zone,
// so it is read as its text "YYYY-MM-DD".
const DATE_OID = 1082;
const dateAsText = {
  getTypeParser: ((oid: number, format?: "text" | "binary") =>
    oid === DATE_OID && format !== "binary"
      ? (value: string) => value
      : types.getTypeParser(oid, format)) as typeof types.getTypeParser,
};

let poolInstance: Pool | undefined;

export function getPool(): Pool {
  if (poolInstance) {
    return poolInstance;
  }
  poolInstance = new Pool({ ...getDBConfig(), ...dbPoolConfig, types: dateAsText });
  poolInstance.on("error", (error) => {
    log.error({ err: error }, "unexpected error on idle database client");
  });
  return poolInstance;
}
