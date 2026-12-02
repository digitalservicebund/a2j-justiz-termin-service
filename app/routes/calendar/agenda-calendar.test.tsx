import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AgendaCalendar from "./agenda-calendar";
import type { CalendarEvent } from "./agenda-calendar-events";

const event = (overrides: Partial<CalendarEvent>): CalendarEvent => ({
  id: "s1",
  title: "Verhandlung 574 C 1/99",
  start: "2099-01-05T08:00:00.000Z",
  end: "2099-01-05T11:00:00.000Z",
  path: "/overview/a1",
  status: "tentative",
  statusText: "Vorläufig",
  details: "Verfügbar: Person A",
  ...overrides,
});

function renderCalendar(events: CalendarEvent[]) {
  const Stub = createRoutesStub([
    { path: "/kalender", Component: () => <AgendaCalendar events={events} /> },
    { path: "/overview/:appointmentId", Component: () => <h1>Terminumfrage</h1> },
  ]);
  return render(<Stub initialEntries={["/kalender"]} />);
}

describe("AgendaCalendar", () => {
  beforeEach(() => {
    // Monday, 5 January 2099, 06:00 in Berlin. Only Date is faked, so FullCalendar's timers run.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2099-01-05T05:00:00Z") });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts with the list of the month, in German, with buttons for the three views", async () => {
    renderCalendar([event({})]);

    expect(await screen.findByRole("heading", { level: 2, name: "Januar 2099" })).toBeVisible();
    for (const name of ["Liste", "Woche", "Monat"]) {
      expect(screen.getByRole("button", { name })).toBeVisible();
    }
    expect(screen.getByRole("button", { name: "Liste" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Woche" })).toHaveAttribute("title", "Wochenansicht");
    expect(screen.getByRole("button", { name: "Liste" })).toHaveAttribute("title", "Listenansicht");
    expect(screen.getByRole("button", { name: "Zurück" })).toHaveAttribute(
      "title",
      "Vorheriger Monat",
    );
    expect(screen.getByRole("button", { name: "Weiter" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Heute" })).toBeVisible();
  });

  it("shows each event in Berlin time with its status, who is available and a link to its page", async () => {
    renderCalendar([event({})]);

    const link = await screen.findByRole("link", { name: "Verhandlung 574 C 1/99" });
    expect(link).toHaveAttribute("href", "/overview/a1");
    const row = link.closest("tr")!;
    // 08:00 UTC is 09:00 in Berlin in winter.
    expect(row).toHaveTextContent("09:00 - 12:00");
    expect(row).toHaveTextContent("Vorläufig");
    expect(row).toHaveTextContent("Verfügbar: Person A");
  });

  it("puts an event shortly after midnight in Berlin on the Berlin day, not the UTC one", async () => {
    // 23:15 UTC on the 6th is 00:15 in Berlin on the 7th.
    renderCalendar([event({ start: "2099-01-06T23:15:00.000Z", end: "2099-01-07T00:15:00.000Z" })]);

    const link = await screen.findByRole("link", { name: "Verhandlung 574 C 1/99" });
    expect(link.closest("tr")).toHaveTextContent("00:15 - 01:15");
    const dayHeading = screen.getByText("Mittwoch, 7. Januar 2099");
    expect(dayHeading.closest("tr")).toHaveAttribute("data-date", "2099-01-07");
    expect(screen.queryByText("Dienstag, 6. Januar 2099")).not.toBeInTheDocument();
  });

  it("shows an event across the switch to summer time with its Berlin times", async () => {
    vi.setSystemTime(new Date("2099-03-02T10:00:00Z"));
    // 29 March 2099 is the last Sunday of March: 00:30 UTC is 01:30 CET, 01:30 UTC is 03:30 CEST.
    renderCalendar([event({ start: "2099-03-29T00:30:00.000Z", end: "2099-03-29T01:30:00.000Z" })]);

    const link = await screen.findByRole("link", { name: "Verhandlung 574 C 1/99" });
    expect(link.closest("tr")).toHaveTextContent("01:30 - 03:30");
    expect(screen.getByText("Sonntag, 29. März 2099").closest("tr")).toHaveAttribute(
      "data-date",
      "2099-03-29",
    );
  });

  it("switches to the week, starting on Monday, and to the month", async () => {
    const user = userEvent.setup();
    renderCalendar([event({})]);

    await user.click(await screen.findByRole("button", { name: "Woche" }));
    expect(screen.getByRole("button", { name: "Woche" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("05.01.2099 – 11.01.2099");
    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(headers.find(Boolean)).toMatch(/^Mo\./);
    // jsdom has no layout, so the time grid places no events. The screenshots show them.

    await user.click(screen.getByRole("button", { name: "Monat" }));
    expect(screen.getByRole("button", { name: "Monat" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { level: 2, name: "Januar 2099" })).toBeVisible();
    expect(screen.getAllByRole("columnheader")[0]).toHaveTextContent("Mo");
    expect(screen.getByRole("link", { name: "Verhandlung 574 C 1/99" })).toHaveAttribute(
      "href",
      "/overview/a1",
    );
  });

  it("marks a cancelled part as such, in words", async () => {
    renderCalendar([
      event({
        status: "cancelled",
        statusText: "Abgesagt",
        details: "Nicht alle Verfahrensbeteiligten sind verfügbar.",
      }),
    ]);

    const row = (await screen.findByRole("link", { name: "Verhandlung 574 C 1/99" })).closest(
      "tr",
    )!;
    expect(within(row).getByText("Abgesagt")).toBeVisible();
    expect(row).toHaveClass("agenda-calendar__event--cancelled");
  });

  it("says when nothing is planned in the shown month", async () => {
    renderCalendar([]);

    expect(
      await screen.findByText(
        "In diesem Zeitraum stehen keine Termine und keine vorläufigen Zeitfenster an.",
      ),
    ).toBeVisible();
  });
});
