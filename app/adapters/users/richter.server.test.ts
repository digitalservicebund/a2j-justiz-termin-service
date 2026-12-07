// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fakeDb } from "~tests/fake-db";

import {
  getJudgeNotificationSettings,
  getNotificationSettings,
  getResponseWorkingDays,
  setNotificationSettings,
  setResponseWorkingDays,
} from "./richter.server.ts";

describe("getNotificationSettings", () => {
  it("has the defaults for a user without a richter row", async () => {
    const { db } = fakeDb(() => ({ rows: [] }));

    expect(await getNotificationSettings(db, "j1")).toEqual({
      onFinished: true,
      onEachAnswer: false,
      onDeadlineReached: true,
    });
  });

  it("reads what the user chose", async () => {
    const { db, queries } = fakeDb(() => ({
      rows: [
        {
          notify_on_finished: false,
          notify_on_each_answer: true,
          notify_on_deadline_reached: false,
        },
      ],
    }));

    expect(await getNotificationSettings(db, "j1")).toEqual({
      onFinished: false,
      onEachAnswer: true,
      onDeadlineReached: false,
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
      rows: [
        { notify_on_finished: null, notify_on_each_answer: null, notify_on_deadline_reached: null },
      ],
    }));

    expect(await getJudgeNotificationSettings(db, "a1")).toEqual({
      onFinished: true,
      onEachAnswer: false,
      onDeadlineReached: true,
    });
  });

  it("reads what the judge of the appointment chose", async () => {
    const { db, queries } = fakeDb(() => ({
      rows: [
        {
          notify_on_finished: false,
          notify_on_each_answer: false,
          notify_on_deadline_reached: false,
        },
      ],
    }));

    expect(await getJudgeNotificationSettings(db, "a1")).toEqual({
      onFinished: false,
      onEachAnswer: false,
      onDeadlineReached: false,
    });
    expect(queries[0]!.sql).toContain('left join "richter"');
  });
});

describe("setNotificationSettings", () => {
  it("creates the row or updates both settings, and leaves the court alone", async () => {
    const { db, queries } = fakeDb();

    await setNotificationSettings(db, "j1", {
      onFinished: false,
      onEachAnswer: true,
      onDeadlineReached: false,
    });

    expect(queries).toHaveLength(1);
    const [{ sql, parameters }] = queries as [(typeof queries)[0]];
    expect(sql).toMatch(
      /^insert into "richter" \("user_id", "notify_on_finished", "notify_on_each_answer", "notify_on_deadline_reached"\) values/,
    );
    const update = sql.slice(sql.indexOf("on conflict"));
    expect(update).toMatch(/^on conflict \("user_id"\) do update set/);
    expect(update).toContain('"notify_on_finished" =');
    expect(update).toContain('"notify_on_each_answer" =');
    expect(sql).not.toContain("court_code");
    expect(sql).toContain('"notify_on_deadline_reached" =');
    expect(parameters.slice(0, 7)).toEqual(["j1", false, true, false, false, true, false]);
  });
});

describe("getResponseWorkingDays", () => {
  it("has the default of 5 for a user without a richter row", async () => {
    const { db } = fakeDb(() => ({ rows: [] }));

    expect(await getResponseWorkingDays(db, "j1")).toBe(5);
  });

  it("reads what the user chose, also 0", async () => {
    const { db, queries } = fakeDb(() => ({ rows: [{ response_working_days: 0 }] }));

    expect(await getResponseWorkingDays(db, "j1")).toBe(0);
    expect(queries[0]!.parameters).toContain("j1");
  });
});

describe("setResponseWorkingDays", () => {
  it("creates the row or updates the number, and leaves the rest alone", async () => {
    const { db, queries } = fakeDb();

    await setResponseWorkingDays(db, "j1", 7);

    expect(queries).toHaveLength(1);
    const { sql, parameters } = queries[0]!;
    expect(sql).toMatch(/^insert into "richter" \("user_id", "response_working_days"\) values/);
    expect(sql).toMatch(/on conflict \("user_id"\) do update set "response_working_days" =/);
    expect(sql).not.toContain("court_code");
    expect(parameters.slice(0, 2)).toEqual(["j1", 7]);
  });
});
