import { existsSync } from "node:fs";
import path from "node:path";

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

// The runtime user jts_app, which may only read and write data (see "Database users" in the README).
// Until the deployment mounts its credentials, the app falls back to the owner jts.
export function getDBConfig(): DBConfig {
  const secretsPath = process.env.SECRETS_FILE_PATH;
  const runtimeMounted =
    !secretsPath || existsSync(path.resolve(secretsPath, "database", "jts_app_user"));
  const user = runtimeMounted ? "jts_app" : "jts";
  return {
    ...connection(),
    user: requireSecret("database", `${user}_user`, "DATABASE_USER"),
    password: requireSecret("database", `${user}_password`, "DATABASE_PASSWORD"),
  };
}

// The owner jts, which runs the migrations and may change the schema.
export function getMigrationDBConfig(): DBConfig {
  return {
    ...connection(),
    user: requireSecret("database", "jts_user", "DATABASE_MIGRATION_USER"),
    password: requireSecret("database", "jts_password", "DATABASE_MIGRATION_PASSWORD"),
  };
}
