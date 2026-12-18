import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { readFeedAppointments } from "~/adapters/appointments/calendar-feed.server";
import { requireRole } from "~/adapters/session/session";
import type { AnsweredSlot, FeedAppointment } from "~/core/domain/availability";
import type { TimeRange } from "~/core/domain/time/time-range";

import Agenda, { loader } from "./agenda";

vi.mock("~/adapters/appointments/calendar-feed.server", () => ({
  readFeedAppointments: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));
vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));

const judge = { id: "j1", name: "Judge A", email: "judge.a@example.com", roles: ["richter"] };

// Berlin is UTC+1 in winter. Far in the future, so every event lies after today.
const range = (date: string, from: string, to: string) => ({
  start: Temporal.Instant.from(`${date}T${from}:00+01:00`),
  end: Temporal.Instant.from(`${date}T${to}:00+01:00`),
});

const slot = (id: string, times: TimeRange, names: string[] = []): AnsweredSlot => ({
  id,
  ...times,
  responses: names.map((name, index) => ({
    participantId: `p${index}`,
    name,
    available: true,
    windows: [times],
  })),
  remaining: [times],
});

const openAppointment: FeedAppointment = {
  id: "a1",
  aktenzeichen: "574 C 1/99",
  courtCode: "B2402",
  calendarSequence: 0,
  confirmed: null,
  slots: [
    slot("s1", range("2099-01-05", "09:00", "12:00"), ["Person A"]),
    slot("s2", range("2099-01-07", "13:00", "15:00")),
  ],
};

const confirmedAppointment: FeedAppointment = {
  id: "a2",
  aktenzeichen: "574 C 2/99",
  courtCode: null,
  calendarSequence: 1,
  confirmed: { slotId: "s3", ...range("2099-01-05", "14:00", "15:00") },
  slots: [slot("s3", range("2099-01-05", "13:00", "16:00"))],
};

function renderPage() {
  const Stub = createRoutesStub([
    { path: "/kalender", Component: Agenda, loader },
    { path: "/overview/:appointmentId", Component: () => <h1>Terminanfrage</h1> },
  ]);
  return render(<Stub initialEntries={["/kalender"]} />);
}

describe("Agenda", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue({ ...judge, roles: ["richter"] });
    vi.mocked(readFeedAppointments).mockResolvedValue([openAppointment, confirmedAppointment]);
  });

  it("reads the events of the signed-in user", async () => {
    const result = await loader({ request: new Request("http://localhost/kalender") });

    expect(readFeedAppointments).toHaveBeenCalledWith({ db: true }, "j1");
    expect(result.days.map(({ key }) => key)).toEqual(["2099-01-05", "2099-01-07"]);
  });

  it("requires a signed-in user", async () => {
    const unauthorized = new Response(null, { status: 302 });
    vi.mocked(requireRole).mockRejectedValue(unauthorized);

    await expect(loader({ request: new Request("http://localhost/kalender") })).rejects.toBe(
      unauthorized,
    );
    expect(readFeedAppointments).not.toHaveBeenCalled();
  });

  it("lists the events by day, with their status, Terminanfrage and who is available, without the court", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Kalender" })).toBeVisible();
    expect(
      within(screen.getByRole("main"))
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(["Montag, 5. Januar 2099", "Mittwoch, 7. Januar 2099"]);

    const monday = within(screen.getByRole("list", { name: "Montag, 5. Januar 2099" }));
    const [tentative, confirmed] = monday.getAllByRole("listitem");
    expect(tentative).toHaveTextContent("09:00 bis 12:00");
    expect(within(tentative!).getByText("Vorläufig")).toBeVisible();
    expect(
      within(tentative!).getByRole("link", { name: "Verhandlung 574 C 1/99" }),
    ).toHaveAttribute("href", "/overview/a1");
    expect(tentative).not.toHaveTextContent("Amtsgericht");
    expect(tentative).toHaveTextContent("Verfügbar: Person A");

    expect(confirmed).toHaveTextContent("14:00 bis 15:00");
    expect(within(confirmed!).getByText("Bestätigt")).toBeVisible();
    expect(
      within(confirmed!).getByRole("link", { name: "Verhandlung 574 C 2/99" }),
    ).toHaveAttribute("href", "/overview/a2");
  });

  it("marks a slot the answers ruled out as cancelled", async () => {
    const ruledOut = { ...slot("s4", range("2099-01-08", "09:00", "11:00")), remaining: [] };
    vi.mocked(readFeedAppointments).mockResolvedValue([{ ...openAppointment, slots: [ruledOut] }]);
    renderPage();

    const entry = within(
      await screen.findByRole("list", { name: "Donnerstag, 8. Januar 2099" }),
    ).getByRole("listitem");
    expect(entry).toHaveTextContent("09:00 bis 11:00");
    expect(within(entry).getByText("Abgesagt")).toBeVisible();
    expect(entry).toHaveTextContent("Nicht alle Verfahrensbeteiligten sind verfügbar.");
    expect(entry).toHaveClass("agenda__entry--cancelled");
    expect(within(entry).getByRole("link", { name: "Verhandlung 574 C 1/99" })).toBeVisible();
  });

  it("shows the gap the answers left in a slot as a cancelled entry of its own", async () => {
    const split: AnsweredSlot = {
      ...slot("s4", range("2099-01-08", "10:00", "14:00"), ["Person A"]),
      remaining: [range("2099-01-08", "10:00", "11:00"), range("2099-01-08", "13:00", "14:00")],
    };
    vi.mocked(readFeedAppointments).mockResolvedValue([{ ...openAppointment, slots: [split] }]);
    renderPage();

    const [before, gap, after] = within(
      await screen.findByRole("list", { name: "Donnerstag, 8. Januar 2099" }),
    ).getAllByRole("listitem");
    expect(before).toHaveTextContent("10:00 bis 11:00");
    expect(within(before!).getByText("Vorläufig")).toBeVisible();
    expect(before).toHaveTextContent("Verfügbar: Person A");
    expect(gap).toHaveTextContent("11:00 bis 13:00");
    expect(within(gap!).getByText("Abgesagt")).toBeVisible();
    expect(gap).toHaveTextContent("Nicht alle Verfahrensbeteiligten sind verfügbar.");
    expect(gap).not.toHaveTextContent("Person A");
    expect(after).toHaveTextContent("13:00 bis 14:00");
    expect(within(after!).getByText("Vorläufig")).toBeVisible();
  });

  it("names each day's list by its heading, without a landmark per day", async () => {
    renderPage();

    const heading = await screen.findByRole("heading", {
      level: 2,
      name: "Montag, 5. Januar 2099",
    });
    expect(screen.getByRole("list", { name: "Montag, 5. Januar 2099" })).toHaveAttribute(
      "aria-labelledby",
      heading.id,
    );
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("marks the calendar as the current page of the navigation", async () => {
    renderPage();

    const nav = await screen.findByRole("navigation", { name: "Bereiche" });
    expect(within(nav).getByRole("link", { name: "Kalender" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("says when nothing is coming up", async () => {
    vi.mocked(readFeedAppointments).mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText(
        "Ab heute stehen keine Termine und keine vorläufigen Zeitfenster an.",
      ),
    ).toBeVisible();
    expect(
      within(screen.getByRole("main")).queryByRole("heading", { level: 2 }),
    ).not.toBeInTheDocument();
  });
});
