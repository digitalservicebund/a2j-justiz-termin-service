import { describe, expect, it } from "vitest";

import {
  DEFAULT_NOTIFICATION_SETTINGS,
  judgeEmailFor,
  notificationSettings,
} from "./notification-settings.ts";

describe("notificationSettings", () => {
  it("has the finished e-mail on and the e-mail for every answer off for a judge without a row", () => {
    expect(notificationSettings(undefined)).toEqual({ onFinished: true, onEachAnswer: false });
    expect(DEFAULT_NOTIFICATION_SETTINGS).toEqual({ onFinished: true, onEachAnswer: false });
  });

  it("does not hand out the defaults for changing", () => {
    const settings = notificationSettings(undefined);
    settings.onFinished = false;
    expect(notificationSettings(undefined).onFinished).toBe(true);
  });

  it("takes what the judge chose from the row", () => {
    expect(
      notificationSettings({ notify_on_finished: false, notify_on_each_answer: true }),
    ).toEqual({ onFinished: false, onEachAnswer: true });
    expect(
      notificationSettings({ notify_on_finished: false, notify_on_each_answer: false }),
    ).toEqual({ onFinished: false, onEachAnswer: false });
  });
});

const settings = (onFinished: boolean, onEachAnswer: boolean) => ({ onFinished, onEachAnswer });

describe("judgeEmailFor", () => {
  it.each([
    [true, false, null, null],
    [true, false, "all-answered", "finished"],
    [true, false, "no-window", "finished"],
    [true, true, null, "answer"],
    [true, true, "all-answered", "finished"],
    [false, true, null, "answer"],
    [false, true, "no-window", null],
    [false, false, null, null],
    [false, false, "all-answered", null],
  ] as const)(
    "finished e-mail %s, every answer %s, finished %s: %s",
    (onFinished, onEachAnswer, finished, email) => {
      expect(judgeEmailFor(settings(onFinished, onEachAnswer), finished)).toBe(email);
    },
  );
});
