// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fakeDb } from "~tests/fake-db";

import { addressKey, takeMagicLinkAllowance } from "./magic-link-throttle.server.ts";

describe("addressKey", () => {
  it("is the same for the same address, however it is written", () => {
    expect(addressKey(" Person.A@Example.com ", "secret")).toBe(
      addressKey("person.a@example.com", "secret"),
    );
  });

  it("does not contain the address and depends on the secret", () => {
    const key = addressKey("person.a@example.com", "secret");
    expect(key).not.toMatch(/person|example/);
    expect(key).not.toBe(addressKey("person.a@example.com", "another secret"));
    expect(key).not.toBe(addressKey("person.b@example.com", "secret"));
  });
});

// A database whose counter stands at `count` after the request.
function counting(count: number) {
  return fakeDb((query) => (query.sql.startsWith("insert") ? { rows: [{ count }] } : {}));
}

describe("takeMagicLinkAllowance", () => {
  it("allows up to five links in the window", async () => {
    expect(await takeMagicLinkAllowance(counting(1).db, "key")).toBe(true);
    expect(await takeMagicLinkAllowance(counting(5).db, "key")).toBe(true);
    expect(await takeMagicLinkAllowance(counting(6).db, "key")).toBe(false);
  });

  it("counts in one statement, restarting the window once it has ended", async () => {
    const { db, queries } = counting(1);
    await takeMagicLinkAllowance(db, "key", { max: 5, windowSeconds: 900 });
    const [upsert] = queries;
    expect(upsert!.sql).toMatch(/^insert into "magic_link_throttle"/);
    expect(upsert!.sql).toContain('on conflict ("key") do update set');
    expect(upsert!.sql).toContain("magic_link_throttle.count + 1");
    expect(upsert!.sql).toContain("make_interval(secs => $");
    expect(upsert!.parameters).toContain("key");
    expect(upsert!.parameters).toContain(900);
  });

  it("deletes the counters of windows that have ended", async () => {
    const { db, queries } = counting(1);
    await takeMagicLinkAllowance(db, "key", { max: 5, windowSeconds: 900 });
    expect(queries[1]!.sql).toMatch(
      /^delete from "magic_link_throttle" where "window_start" <= now\(\) - make_interval/,
    );
  });
});
