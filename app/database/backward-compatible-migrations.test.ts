// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// The previous release keeps serving while a new pod migrates (see "Migrations" in the README), so a
// migration must not remove or rename what that release still uses. This test finds such changes in
// the `up` of every migration after LAST_UNCHECKED. A change that is safe because the previous
// release no longer uses the column or table (the contract step) is marked with a comment that
// says so, on the line of the change or the line above:
//   // contract: unused since the release that read court_code instead (#123)

// Migrations up to this number were deployed before the rule; 0020 renamed a column in one step.
const LAST_UNCHECKED = 30;

const BREAKING = [
  /\.dropTable\(/,
  /\.dropColumn\(/,
  /\.renameColumn\(/,
  /\.renameTo\(/,
  /\.setNotNull\(/,
  /\.setDataType\(/,
  /\bdrop\s+(table|column)\b/i,
  /\brename\s+(to|column)\b/i,
  /\bset\s+not\s+null\b/i,
  /\balter\s+column\s+\S+\s+(set\s+data\s+)?type\b/i,
];

const CONTRACT = /\/\/\s*contract:/i;

// The lines of a migration's `up` that change the schema in a way the previous release may not
// survive, unless they are marked as a contract step.
function unmarkedBreakingChanges(source: string): string[] {
  const down = source.search(/export\s+async\s+function\s+down\b/);
  const lines = (down === -1 ? source : source.slice(0, down)).split("\n");
  return lines.filter((line, index) => {
    if (!BREAKING.some((pattern) => pattern.test(line))) return false;
    const marked = CONTRACT.test(line) || CONTRACT.test(lines[index - 1] ?? "");
    return !marked;
  });
}

function read(migration: string): string {
  return readFileSync(new URL(`./migrations/${migration}`, import.meta.url), "utf8");
}

describe("unmarkedBreakingChanges", () => {
  it("finds dropped, renamed and tightened columns and tables in up", () => {
    const source = `
      export async function up(db) {
        await db.schema.alterTable("a").dropColumn("x").execute();
        await db.schema.alterTable("a").renameColumn("y", "z").execute();
        await db.schema.alterTable("a").alterColumn("w", (col) => col.setNotNull()).execute();
        await sql\`alter table b drop column v\`.execute(db);
        await sql\`alter table b alter column u type text\`.execute(db);
        await db.schema.dropTable("c").execute();
      }`;

    expect(unmarkedBreakingChanges(source)).toHaveLength(6);
  });

  it("allows additive changes, everything in down, and marked contract steps", () => {
    const source = `
      export async function up(db) {
        await db.schema.createTable("a").addColumn("x", "text").execute();
        await db.schema.alterTable("b").addColumn("y", "text", (col) => col.notNull().defaultTo("")).execute();
        // contract: unused since the release that reads y (#123)
        await db.schema.alterTable("b").dropColumn("old").execute();
        await sql\`alter table b drop column older\`.execute(db); // contract: unused since #120
      }

      export async function down(db) {
        await db.schema.alterTable("b").dropColumn("y").execute();
        await db.schema.dropTable("a").execute();
      }`;

    expect(unmarkedBreakingChanges(source)).toEqual([]);
  });
});

describe("migrations", () => {
  it(`after ${LAST_UNCHECKED} work with the previous release`, () => {
    const folder = fileURLToPath(new URL("./migrations", import.meta.url));
    const violations = Object.fromEntries(
      readdirSync(folder)
        .filter((name) => /^\d{4}-.+\.ts$/.test(name))
        .filter((name) => Number(name.slice(0, 4)) > LAST_UNCHECKED)
        .map((name) => [name, unmarkedBreakingChanges(read(name))] as const)
        .filter(([, lines]) => lines.length > 0),
    );

    // Split a breaking change into expand and contract steps, or mark the contract step.
    expect(violations).toEqual({});
  });

  it("would have caught the rename in 0020", () => {
    expect(unmarkedBreakingChanges(read("0020-admin-managed-court.ts"))).not.toEqual([]);
  });
});
