import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDBConfig, getMigrationDBConfig } from "./config.ts";

describe("getDBConfig", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_HOST", "localhost");
    vi.stubEnv("DATABASE_PORT", "5433");
    vi.stubEnv("DATABASE_NAME", "jts-db");
    vi.stubEnv("DATABASE_USER", "env-user");
    vi.stubEnv("DATABASE_PASSWORD", "env-password");
    vi.stubEnv("DATABASE_SSL_MODE", "");
    vi.stubEnv("SECRETS_FILE_PATH", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads the connection details and credentials from the environment", () => {
    expect(getDBConfig()).toEqual({
      host: "localhost",
      port: 5433,
      user: "env-user",
      password: "env-password",
      database: "jts-db",
      ssl: false,
    });
  });

  it("reads the migration credentials from their own variables", () => {
    vi.stubEnv("DATABASE_MIGRATION_USER", "env-owner");
    vi.stubEnv("DATABASE_MIGRATION_PASSWORD", "env-owner-password");

    expect(getMigrationDBConfig()).toEqual({
      host: "localhost",
      port: 5433,
      user: "env-owner",
      password: "env-owner-password",
      database: "jts-db",
      ssl: false,
    });
  });

  it("enables TLS when DATABASE_SSL_MODE is verify-full", () => {
    vi.stubEnv("DATABASE_SSL_MODE", "verify-full");

    expect(getDBConfig().ssl).toBe(true);
  });

  it("throws when a required variable is missing", () => {
    vi.stubEnv("DATABASE_HOST", "");

    expect(() => getDBConfig()).toThrow('"DATABASE_HOST"');
  });

  describe("with mounted secrets", () => {
    let secretsDir: string;

    beforeEach(() => {
      secretsDir = mkdtempSync(path.join(tmpdir(), "secrets-"));
      mkdirSync(path.join(secretsDir, "database"));
      writeFileSync(path.join(secretsDir, "database", "jts_user"), "jts\n");
      writeFileSync(path.join(secretsDir, "database", "jts_password"), "file-password\n");
      vi.stubEnv("SECRETS_FILE_PATH", secretsDir);
    });

    afterEach(() => {
      rmSync(secretsDir, { recursive: true });
    });

    it("falls back to the owner jts while the runtime user is not mounted", () => {
      expect(getDBConfig()).toMatchObject({
        user: "jts",
        password: "file-password",
      });
    });

    it("connects as the runtime user jts_app once it is mounted", () => {
      writeFileSync(path.join(secretsDir, "database", "jts_app_user"), "jts_app\n");
      writeFileSync(path.join(secretsDir, "database", "jts_app_password"), "app-password\n");

      expect(getDBConfig()).toMatchObject({ user: "jts_app", password: "app-password" });
    });

    it("migrates as the owner jts even when the runtime user is mounted", () => {
      writeFileSync(path.join(secretsDir, "database", "jts_app_user"), "jts_app\n");
      writeFileSync(path.join(secretsDir, "database", "jts_app_password"), "app-password\n");

      expect(getMigrationDBConfig()).toMatchObject({ user: "jts", password: "file-password" });
    });

    it("throws when the owner is not mounted for migrating", () => {
      rmSync(path.join(secretsDir, "database", "jts_user"));

      expect(() => getMigrationDBConfig()).toThrow("jts_user");
    });

    it("throws when a secret file is missing", () => {
      rmSync(path.join(secretsDir, "database", "jts_password"));

      expect(() => getDBConfig()).toThrow("jts_password");
    });
  });
});
