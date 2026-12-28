import type { PoolConfig } from "pg";

import { requireEnv } from "../lib/infra/env.ts";
import { requireSecret } from "../lib/infra/secrets.ts";

type DBConfig = Pick<PoolConfig, "host" | "port" | "user" | "password" | "database" | "ssl">;

function connection(): Omit<DBConfig, "user" | "password"> {
  return {
    host: requireEnv("DATABASE_HOST"),
    port: Number.parseInt(requireEnv("DATABASE_PORT"), 10),
    database: requireEnv("DATABASE_NAME"),
    ssl: process.env.DATABASE_SSL_MODE === "verify-full",
  };
}

// pg calls `password` for each new connection, so the pool picks up a rotated password without a
// restart. Open connections stay logged in; Postgres does not end them when the password changes.
function runtimePassword(): string {
  return requireSecret("database", "jts_app_password", "DATABASE_PASSWORD");
}

// The runtime user jts_app, which may only read and write data (see "Database users" in the README).
export function getDBConfig(): DBConfig {
  runtimePassword(); // fail when creating the pool, not at the first query
  return {
    ...connection(),
    user: requireSecret("database", "jts_app_user", "DATABASE_USER"),
    password: runtimePassword,
  };
}

// The owner jts, which runs the migrations and may change the schema. Deployed, only the migration
// job has its credentials.
export function getMigrationDBConfig(): DBConfig {
  return {
    ...connection(),
    user: requireSecret("database", "jts_user", "DATABASE_MIGRATION_USER"),
    password: requireSecret("database", "jts_password", "DATABASE_MIGRATION_PASSWORD"),
  };
}
