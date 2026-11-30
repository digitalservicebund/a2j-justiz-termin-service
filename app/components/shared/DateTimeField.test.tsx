import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";
import { withPilotFeatures } from "~tests/pilot-features";

import type { PilotFeature } from "~/core/domain/pilot-feature";

import { DateField, TimeField } from "./DateTimeField";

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

  it("keeps the separate fields when told to, whatever the pilot feature says", async () => {
    const { marker } = renderWith(
      ["native-date-time"],
      <DateField split label="Datum" names={dateNames} value={value} />,
    );

    expect(await screen.findByRole("textbox", { name: "Tag" })).toBeInTheDocument();
    expect(marker("date")).toHaveValue("split");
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
