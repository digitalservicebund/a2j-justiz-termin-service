import { afterEach, describe, expect, it } from "vitest";

import { supportsInvokerCommands } from "./invoker-commands.ts";

const prototype = HTMLButtonElement.prototype as unknown as Record<string, unknown>;

afterEach(() => {
  delete prototype.commandForElement;
});

describe("supportsInvokerCommands", () => {
  it("is false where buttons have no commandForElement", () => {
    expect(supportsInvokerCommands()).toBe(false);
  });

  it("is true where buttons have commandForElement", () => {
    prototype.commandForElement = null;
    expect(supportsInvokerCommands()).toBe(true);
  });
});
