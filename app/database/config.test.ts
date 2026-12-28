import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDBConfig, getMigrationDBConfig } from "./config.ts";

function passwordOf(config: ReturnType<typeof getDBConfig>): unknown {
  return typeof config.password === "function" ? config.password() : config.password;
}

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
    const config = getDBConfig();

    expect(config).toEqual({
      host: "localhost",
      port: 5433,
      user: "env-user",
      password: expect.any(Function),
      database: "jts-db",
      ssl: false,
    });
    expect(passwordOf(config)).toBe("env-password");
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
      writeFileSync(path.join(secretsDir, "database", "jts_app_user"), "jts_app\n");
      writeFileSync(path.join(secretsDir, "database", "jts_app_password"), "app-password\n");
      vi.stubEnv("SECRETS_FILE_PATH", secretsDir);
    });

    afterEach(() => {
      rmSync(secretsDir, { recursive: true });
    });

    it("connects as the runtime user jts_app", () => {
      const config = getDBConfig();

      expect(config.user).toBe("jts_app");
      expect(passwordOf(config)).toBe("app-password");
    });

    it("reads the password again for each new connection, so a rotated password needs no restart", () => {
      const config = getDBConfig();
      writeFileSync(path.join(secretsDir, "database", "jts_app_password"), "rotated-password\n");

      expect(passwordOf(config)).toBe("rotated-password");
    });

    it("throws for a new connection when the password file disappears later", () => {
      const config = getDBConfig();
      rmSync(path.join(secretsDir, "database", "jts_app_password"));

      expect(() => passwordOf(config)).toThrow("jts_app_password");
    });

    it("does not fall back to the owner jts when the runtime user is not mounted", () => {
      rmSync(path.join(secretsDir, "database", "jts_app_user"));

      expect(() => getDBConfig()).toThrow("jts_app_user");
    });

    it("migrates as the owner jts", () => {
      expect(getMigrationDBConfig()).toMatchObject({ user: "jts", password: "file-password" });
    });

    it("throws when the owner is not mounted for migrating", () => {
      rmSync(path.join(secretsDir, "database", "jts_user"));

      expect(() => getMigrationDBConfig()).toThrow("jts_user");
    });

    it("throws when a secret file is missing", () => {
      rmSync(path.join(secretsDir, "database", "jts_app_password"));

      expect(() => getDBConfig()).toThrow("jts_app_password");
    });
  });
});
