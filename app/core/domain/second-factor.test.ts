import { describe, expect, it } from "vitest";

import { normalizeCode } from "./second-factor.ts";

describe("normalizeCode", () => {
  it("takes six digits, also with spaces or a hyphen in between", () => {
    expect(normalizeCode("123456")).toBe("123456");
    expect(normalizeCode(" 123 456 ")).toBe("123456");
    expect(normalizeCode("123-456")).toBe("123456");
  });

  it("rejects anything else", () => {
    for (const input of ["", "12345", "1234567", "12345a", "abcdef"]) {
      expect(normalizeCode(input)).toBeNull();
    }
  });
});
