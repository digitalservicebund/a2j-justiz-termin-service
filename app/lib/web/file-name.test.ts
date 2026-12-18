import { describe, expect, it } from "vitest";

import { fileName, fileNamePart } from "./file-name.ts";

describe("fileNamePart", () => {
  it.each([
    ["574 C 7/26", "574-C-7-26"],
    ["12 C 345/26 (Ü)", "12-C-345-26-Ue"],
    ["Straße äöü ÄÖÜ", "Strasse-aeoeue-AeOeUe"],
    ["Renée Ç", "Renee-C"],
    ["  --a//b..c--  ", "a-b-c"],
    ["Kanzlei A & B; Büro: 3", "Kanzlei-A-B-Buero-3"],
    ["/§$%&", ""],
  ])("cleans %j to %j", (value, cleaned) => {
    expect(fileNamePart(value)).toBe(cleaned);
  });
});

describe("fileName", () => {
  it("joins the cleaned parts and leaves out empty ones", () => {
    expect(fileName(["Terminanfrage", "12 C 345/26 (Ü)", "§", "2026-12-18-14-30"], "pdf")).toBe(
      "Terminanfrage-12-C-345-26-Ue-2026-12-18-14-30.pdf",
    );
  });
});
