import { describe, expect, it, vi } from "vitest";

import { THROTTLE_MS, throttle } from "./throttle";

// A clock the test moves by hand, in milliseconds.
function clock() {
  let time = 0;
  return { now: () => time, advance: (ms: number) => (time += ms) };
}

// A promise the test settles by hand.
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

const ok = (body: unknown = { status: "ok" }) => Response.json(body);

describe("throttle", () => {
  it("runs the check for the first request and answers with its result", async () => {
    const check = vi.fn(async () => ok({ status: "ok", databaseTime: "2026-10-14T10:00:00.000Z" }));
    const loader = throttle(check, clock().now);

    const response = await loader();

    expect(check).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      databaseTime: "2026-10-14T10:00:00.000Z",
    });
  });

  it("answers with the last result, without a new check, within the throttle time", async () => {
    const time = clock();
    const check = vi.fn(async () => ok());
    const loader = throttle(check, time.now);

    await loader();
    time.advance(THROTTLE_MS - 1);
    const response = await loader();

    expect(check).toHaveBeenCalledOnce();
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("runs the check again once the throttle time has passed", async () => {
    const time = clock();
    const check = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(ok())
      .mockResolvedValueOnce(Response.json({ status: "error" }, { status: 503 }));
    const loader = throttle(check, time.now);

    await loader();
    time.advance(THROTTLE_MS);
    const response = await loader();

    expect(check).toHaveBeenCalledTimes(2);
    expect(response.status).toBe(503);
  });

  it("keeps a failed result, with its status, for the throttle time", async () => {
    const time = clock();
    const check = vi.fn(async () => Response.json({ status: "error" }, { status: 503 }));
    const loader = throttle(check, time.now);

    await loader();
    const response = await loader();

    expect(check).toHaveBeenCalledOnce();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "error" });
  });

  it("runs one check for requests that come while it runs", async () => {
    const slow = deferred<Response>();
    const check = vi.fn(() => slow.promise);
    const loader = throttle(check, clock().now);

    const first = loader();
    const second = loader();
    slow.resolve(ok());

    expect(check).toHaveBeenCalledOnce();
    expect((await first).status).toBe(200);
    expect((await second).status).toBe(200);
  });

  it("starts the throttle time when a slow check finishes", async () => {
    const time = clock();
    const check = vi.fn(async () => {
      time.advance(5000);
      return ok();
    });
    const loader = throttle(check, time.now);

    await loader();
    time.advance(THROTTLE_MS - 1);
    await loader();

    expect(check).toHaveBeenCalledOnce();
  });

  it("gives every request a response whose body it can read", async () => {
    const loader = throttle(async () => ok(), clock().now);

    const [a, b] = [await loader(), await loader()];

    expect(await a.json()).toEqual({ status: "ok" });
    expect(await b.json()).toEqual({ status: "ok" });
  });

  it("keeps the results of different checks apart", async () => {
    const time = clock();
    const database = throttle(async () => ok({ status: "ok", check: "database" }), time.now);
    const smtp = throttle(
      async () => Response.json({ status: "error" }, { status: 503 }),
      time.now,
    );

    await database();

    expect((await smtp()).status).toBe(503);
    expect(await (await database()).json()).toEqual({ status: "ok", check: "database" });
  });
});
