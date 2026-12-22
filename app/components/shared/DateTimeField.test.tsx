import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withPilotFeatures } from "~tests/pilot-features";

import type { PilotFeature } from "~/core/domain/pilot-feature";

import {
  DateField,
  deleteOverSeparator,
  formatTyped,
  roundDownToMinuteStep,
  stepTime,
  tabWithinMask,
  TimeField,
} from "./DateTimeField";

const dateNames = { name: "date", day: "day", month: "month", year: "year" };
const timeNames = { name: "start", hour: "startHour", minute: "startMinute" };

function renderWith(features: PilotFeature[], element: ReactNode) {
  const Stub = createRoutesStub(
    withPilotFeatures(features, [{ path: "/", Component: () => <form>{element}</form> }]),
  );
  const { container } = render(<Stub />);
  // The marker is a hidden input, which has no role or name to find it by.
  const marker = (name: string) =>
    container.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}.format"]`);
  return { marker };
}

describe("DateField", () => {
  const value = { day: "3", month: "12", year: "2026" };

  it("shows day, month and year as separate fields by default", async () => {
    const { marker } = renderWith([], <DateField label="Datum" names={dateNames} value={value} />);

    const group = await screen.findByRole("group", { name: "Datum" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tag" })).toHaveValue("3");
    expect(screen.getByRole("textbox", { name: "Monat" })).toHaveValue("12");
    expect(screen.getByRole("textbox", { name: "Jahr" })).toHaveValue("2026");
    expect(marker("date")).toHaveValue("split");
  });

  it("shows one native date input with the pilot feature", async () => {
    const { marker } = renderWith(
      ["native-date-time"],
      <DateField label="Datum" names={dateNames} value={value} />,
    );

    const input = await screen.findByLabelText("Datum");
    expect(input).toHaveAttribute("type", "date");
    expect(input).toHaveAttribute("name", "date");
    expect(input).toHaveValue("2026-12-03");
    expect(screen.queryByRole("textbox", { name: "Tag" })).not.toBeInTheDocument();
    expect(marker("date")).toHaveValue("native");
  });

  it("marks the native input invalid and links it to the messages", async () => {
    renderWith(
      ["native-date-time"],
      <>
        <DateField label="Datum" names={dateNames} value={value} invalid describedBy="date-error" />
        <p id="date-error">Geben Sie ein gültiges Datum an.</p>
      </>,
    );

    const input = await screen.findByLabelText("Datum");
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("Geben Sie ein gültiges Datum an.");
  });
});

describe("TimeField", () => {
  const value = { hour: "9", minute: "5" };

  it("shows hour and minute as separate fields in a group by default", async () => {
    const { marker } = renderWith(
      [],
      <TimeField
        label="Beginn"
        names={timeNames}
        value={value}
        invalid
        describedBy="start-error"
      />,
    );

    const group = await screen.findByRole("group", { name: "Beginn" });
    expect(group).toHaveAttribute("aria-describedby", "start-error");
    expect(screen.getByRole("textbox", { name: "Stunde" })).toHaveValue("9");
    expect(screen.getByRole("textbox", { name: "Minute" })).toBeInvalid();
    expect(marker("start")).toHaveValue("split");
  });

  it("leaves the group out where the page already has one", async () => {
    renderWith([], <TimeField label="Uhrzeit" names={timeNames} value={value} grouped={false} />);

    expect(await screen.findByRole("textbox", { name: "Stunde" })).toBeInTheDocument();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });

  it("shows one native time input with the pilot feature", async () => {
    const { marker } = renderWith(
      ["native-date-time"],
      <TimeField label="Beginn" names={timeNames} value={value} />,
    );

    const input = await screen.findByLabelText("Beginn");
    expect(input).toHaveAttribute("type", "time");
    expect(input).toHaveAttribute("name", "start");
    // The picker offers the minutes in steps of five.
    expect(input).toHaveAttribute("step", "300");
    expect(input).toHaveValue("09:05");
    expect(screen.queryByRole("textbox", { name: "Stunde" })).not.toBeInTheDocument();
    expect(marker("start")).toHaveValue("native");
  });

  it("starts the native input empty when the time is not a clock time", async () => {
    renderWith(
      ["native-date-time"],
      <TimeField label="Beginn" names={timeNames} value={{ hour: "25", minute: "" }} />,
    );

    expect(await screen.findByLabelText("Beginn")).toHaveValue("");
  });
});

describe("TimeField minutes", () => {
  it("rounds a changed time down to five minutes on leaving, and keeps a saved one", async () => {
    renderWith(
      ["native-date-time"],
      <TimeField label="Ende" names={timeNames} value={{ hour: "23", minute: "59" }} />,
    );
    const input = await screen.findByLabelText("Ende");

    fireEvent.blur(input);
    expect(input).toHaveValue("23:59");

    fireEvent.change(input, { target: { value: "14:52" } });
    fireEvent.blur(input);
    expect(input).toHaveValue("14:50");
  });

  it.each([
    ["14:52", "14:50"],
    ["14:55", "14:55"],
    ["09:04", "09:00"],
    ["23:59", "23:55"],
    ["", ""],
  ])("rounds %j down to %j", (time, rounded) => {
    expect(roundDownToMinuteStep(time)).toBe(rounded);
  });
});

const empty = { day: "", month: "", year: "" };

// Safari alone has touchpad gesture events; the test environment already knows its font keyword.
function inSafari() {
  vi.stubGlobal("GestureEvent", class GestureEvent extends Event {});
}

describe("TimeField in Safari", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is a text field that shows --:-- until something is typed, and sends the time as usual", async () => {
    inSafari();
    const { marker } = renderWith(
      ["native-date-time"],
      <TimeField label="Beginn" names={timeNames} value={{ hour: "", minute: "" }} />,
    );

    const input = await screen.findByRole("textbox", { name: "Beginn" });
    expect(input).toHaveAttribute("name", "start");
    expect(input).toHaveAttribute("inputmode", "numeric");
    expect(marker("start")).toHaveValue("native");

    // What is not typed yet shows as "--", also once the field has the focus.
    const rest = () => input.parentElement?.querySelector(".date-time-field__mask");
    await userEvent.click(input);
    expect(rest()).toHaveTextContent("––:––");
    await userEvent.type(input, "9");
    expect(input).toHaveValue("09:");
    expect(rest()).toHaveTextContent("09:––");
    await userEvent.type(input, "52");
    expect(input).toHaveValue("09:52");
    await userEvent.tab();
    expect(input).toHaveValue("09:50");
  });

  it("keeps the native date field, with lines over it while it is empty", async () => {
    inSafari();
    renderWith(["native-date-time"], <DateField label="Datum" names={dateNames} value={empty} />);

    const input = await screen.findByLabelText("Datum");
    expect(input).toHaveAttribute("type", "date");
    expect(input).toHaveAttribute("data-blank", "true");
    expect(input.parentElement?.querySelector(".date-time-field__mask")).toHaveTextContent(
      "––.––.––––",
    );
  });

  it("moves from the hour to the minutes with Tab, deletes over the colon, and leaves", async () => {
    inSafari();
    renderWith(
      ["native-date-time"],
      <TimeField label="Beginn" names={timeNames} value={{ hour: "", minute: "" }} />,
    );
    const input = await screen.findByRole("textbox", { name: "Beginn" });

    await userEvent.type(input, "1");
    await userEvent.tab();
    expect(input).toHaveFocus();
    expect(input).toHaveValue("01:");
    await userEvent.keyboard("30");
    expect(input).toHaveValue("01:30");
    // Deleting the minutes leaves the cursor right after the hour, before the colon of the mask.
    await userEvent.keyboard("{Backspace}{Backspace}");
    expect(input).toHaveValue("01");
    expect(input).toHaveProperty("selectionStart", 2);
    await userEvent.keyboard("{Backspace}");
    expect(input).toHaveValue("0");
    await userEvent.keyboard("930");
    expect(input).toHaveValue("09:30");
    // The arrow keys change the minutes in steps of five.
    await userEvent.keyboard("{ArrowUp}");
    expect(input).toHaveValue("09:35");
    await userEvent.tab();
    expect(input).not.toHaveFocus();
  });

  it("starts with the saved time", async () => {
    inSafari();
    renderWith(
      ["native-date-time"],
      <TimeField label="Beginn" names={timeNames} value={{ hour: "09", minute: "05" }} />,
    );

    expect(await screen.findByRole("textbox", { name: "Beginn" })).toHaveValue("09:05");
  });
});

describe("formatTyped", () => {
  it.each([
    ["", ""],
    ["1", "1"],
    ["9", "09:"],
    ["14", "14:"],
    ["143", "14:3"],
    ["1430", "14:30"],
    ["14300", "14:30"],
    ["9:", "09:"],
    ["1:", "01:"],
    ["9:3", "09:3"],
    ["09:30", "09:30"],
    ["147", "14:07"],
    ["ab12", "12:"],
  ])("shows the time %j as %j", (typed, shown) => {
    expect(formatTyped(typed, "time")).toBe(shown);
  });

  it.each([
    ["2", "2"],
    ["24", "24."],
    ["4", "04."],
    ["241", "24.1"],
    ["243", "24.03."],
    ["2412", "24.12."],
    ["241220", "24.12.20"],
    ["24122026", "24.12.2026"],
    ["241220261", "24.12.2026"],
    ["1.2.", "01.02."],
  ])("shows the date %j as %j", (typed, shown) => {
    expect(formatTyped(typed, "date")).toBe(shown);
  });

  it("leaves no separator at the end while deleting", () => {
    expect(formatTyped("09", "time", true)).toBe("09");
    expect(formatTyped("09:", "time", true)).toBe("09");
    expect(formatTyped("24.12", "date", true)).toBe("24.12");
  });
});

describe("tabWithinMask", () => {
  it("moves from a typed hour to the minutes, adding the colon", () => {
    expect(tabWithinMask("9", 1, "time", false)).toEqual({ value: "09:", start: 3, end: 3 });
    expect(tabWithinMask("09:30", 1, "time", false)).toEqual({ value: "09:30", start: 3, end: 5 });
  });

  it("moves back from the minutes to the hour", () => {
    expect(tabWithinMask("09:3", 4, "time", true)).toEqual({ value: "09:3", start: 0, end: 2 });
  });

  it("leaves the field from an empty first part, the last part, or back from the first", () => {
    expect(tabWithinMask("", 0, "time", false)).toBeNull();
    expect(tabWithinMask("09:30", 5, "time", false)).toBeNull();
    expect(tabWithinMask("09:30", 1, "time", true)).toBeNull();
  });

  it("moves through day, month and year", () => {
    expect(tabWithinMask("4", 1, "date", false)).toEqual({ value: "04.", start: 3, end: 3 });
    expect(tabWithinMask("24.1", 4, "date", false)).toEqual({ value: "24.01.", start: 6, end: 6 });
    expect(tabWithinMask("24.12.2026", 8, "date", true)).toEqual({
      value: "24.12.2026",
      start: 3,
      end: 5,
    });
  });
});

describe("deleteOverSeparator", () => {
  it("deletes the digit before the colon with Backspace", () => {
    expect(deleteOverSeparator("09:", 3, "time", false)).toEqual({ value: "0", caret: 1 });
  });

  it("deletes the digit after the colon with Delete", () => {
    expect(deleteOverSeparator("09:30", 2, "time", true)).toEqual({ value: "09:0", caret: 3 });
  });

  it("deletes as usual away from the colon", () => {
    expect(deleteOverSeparator("09:3", 4, "time", false)).toBeNull();
    expect(deleteOverSeparator("09", 2, "time", false)).toBeNull();
    expect(deleteOverSeparator("09:", 2, "time", true)).toBeNull();
  });
});

describe("stepTime", () => {
  it("changes the hour by one where the cursor is in it, round the day", () => {
    expect(stepTime("09:30", 1, true)).toEqual({ value: "10:30", start: 0, end: 2 });
    expect(stepTime("23:30", 0, true)).toEqual({ value: "00:30", start: 0, end: 2 });
    expect(stepTime("00", 2, false)).toEqual({ value: "23", start: 0, end: 2 });
  });

  it("changes the minutes by five where the cursor is in them, round the hour", () => {
    expect(stepTime("09:30", 5, true)).toEqual({ value: "09:35", start: 3, end: 5 });
    expect(stepTime("09:55", 4, true)).toEqual({ value: "09:00", start: 3, end: 5 });
    expect(stepTime("09:00", 4, false)).toEqual({ value: "09:55", start: 3, end: 5 });
  });

  it("moves a minute between the steps to the next step", () => {
    expect(stepTime("09:32", 5, true)).toEqual({ value: "09:35", start: 3, end: 5 });
    expect(stepTime("09:32", 5, false)).toEqual({ value: "09:30", start: 3, end: 5 });
  });

  it("starts an empty part at 00 going up and at the last value going down", () => {
    expect(stepTime("", 0, true)).toEqual({ value: "00", start: 0, end: 2 });
    expect(stepTime("09:", 3, true)).toEqual({ value: "09:00", start: 3, end: 5 });
    expect(stepTime("09:", 3, false)).toEqual({ value: "09:55", start: 3, end: 5 });
  });
});
