import { Pool, types } from "pg";

import { log } from "../lib/infra/logging.ts";
import { getDBConfig } from "./config.ts";

export const dbPoolConfig = {
  max: 10,
  connectionTimeoutMillis: 2000,
  idleTimeoutMillis: 30000,
  maxUses: 7500,
  statement_timeout: 10000,
} as const;

// pg would turn a `date` into a JS Date at local midnight, which shifts the day in other
// time zones. Keep it as the "YYYY-MM-DD" text Postgres sends.
types.setTypeParser(types.builtins.DATE, (value) => value);

let poolInstance: Pool | undefined;

export function getPool(): Pool {
  if (poolInstance) {
    return poolInstance;
  }
  poolInstance = new Pool({ ...getDBConfig(), ...dbPoolConfig });
  poolInstance.on("error", (error) => {
    log.error({ err: error }, "unexpected error on idle database client");
  });
  return poolInstance;
}
