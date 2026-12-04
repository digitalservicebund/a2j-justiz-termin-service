// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fakeDb } from "~tests/fake-db";

import {
  getJudgeNotificationSettings,
  getNotificationSettings,
  setNotificationSettings,
} from "./richter.server.ts";

describe("getNotificationSettings", () => {
  it("has the defaults for a user without a richter row", async () => {
    const { db } = fakeDb(() => ({ rows: [] }));

    expect(await getNotificationSettings(db, "j1")).toEqual({
      onFinished: true,
      onEachAnswer: false,
    });
  });

  it("reads what the user chose", async () => {
    const { db, queries } = fakeDb(() => ({
      rows: [{ notify_on_finished: false, notify_on_each_answer: true }],
    }));

    expect(await getNotificationSettings(db, "j1")).toEqual({
      onFinished: false,
      onEachAnswer: true,
    });
    expect(queries[0]!.parameters).toEqual(["j1"]);
  });
});

describe("getJudgeNotificationSettings", () => {
  it("is undefined for an unknown appointment", async () => {
    const { db } = fakeDb(() => ({ rows: [] }));

    expect(await getJudgeNotificationSettings(db, "a1")).toBeUndefined();
  });

  it("has the defaults when the judge has no richter row", async () => {
    const { db } = fakeDb(() => ({
      rows: [{ notify_on_finished: null, notify_on_each_answer: null }],
    }));

    expect(await getJudgeNotificationSettings(db, "a1")).toEqual({
      onFinished: true,
      onEachAnswer: false,
    });
  });

  it("reads what the judge of the appointment chose", async () => {
    const { db, queries } = fakeDb(() => ({
      rows: [{ notify_on_finished: false, notify_on_each_answer: false }],
    }));

    expect(await getJudgeNotificationSettings(db, "a1")).toEqual({
      onFinished: false,
      onEachAnswer: false,
    });
    expect(queries[0]!.sql).toContain('left join "richter"');
  });
});

describe("setNotificationSettings", () => {
  it("creates the row or updates both settings, and leaves the court alone", async () => {
    const { db, queries } = fakeDb();

    await setNotificationSettings(db, "j1", { onFinished: false, onEachAnswer: true });

    expect(queries).toHaveLength(1);
    const [{ sql, parameters }] = queries as [(typeof queries)[0]];
    expect(sql).toMatch(
      /^insert into "richter" \("user_id", "notify_on_finished", "notify_on_each_answer"\) values/,
    );
    const update = sql.slice(sql.indexOf("on conflict"));
    expect(update).toMatch(/^on conflict \("user_id"\) do update set/);
    expect(update).toContain('"notify_on_finished" =');
    expect(update).toContain('"notify_on_each_answer" =');
    expect(sql).not.toContain("court_code");
    expect(parameters.slice(0, 5)).toEqual(["j1", false, true, false, true]);
  });
});
