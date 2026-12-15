import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import { getAppointment } from "~/adapters/appointments/appointments.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import { listGuests } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { getHearingSchedule } from "~/adapters/users/sitzungstage.server";
import { toAnsweredSlot, windowKey, type SlotResponse } from "~/core/domain/availability";
import type { AuthUser } from "~/core/domain/user";

import ReviewWindows, { loader } from "./select";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/availability.server", () => ({ readAvailability: vi.fn() }));
vi.mock("~/adapters/appointments/invitations.server", () => ({ listGuests: vi.fn() }));
vi.mock("~/adapters/users/sitzungstage.server", () => ({ getHearingSchedule: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const params = { appointmentId: "a1" };
const url = "http://localhost:3000/overview/a1/select";

// 15:30 to 18:00 Berlin time on Thursday 17 September 2026 and 09:00 to 13:00 on Monday
// 21 September 2026 are 13:30 to 16:00 and 07:00 to 11:00 UTC.
const s1 = {
  id: "s1",
  start: Temporal.Instant.from("2026-09-17T13:30:00Z"),
  end: Temporal.Instant.from("2026-09-17T16:00:00Z"),
};
const s2 = {
  id: "s2",
  start: Temporal.Instant.from("2026-09-21T07:00:00Z"),
  end: Temporal.Instant.from("2026-09-21T11:00:00Z"),
};

const open = {
  id: "a1",
  status: "open" as const,
  aktenzeichen: "574 C 65412/26",
  courtCode: null,
  responseDeadline: Temporal.PlainDate.from("2026-09-10") as Temporal.PlainDate | null,
  slots: [s1, s2],
};

const guests = [
  { id: "p1", email: "person.a@example.com", safeId: null, name: "Person A", invitations: [] },
  { id: "p2", email: "person.b@example.com", safeId: null, name: "Person B", invitations: [] },
];

const answer = (participantId: string, windows: SlotResponse["windows"]): SlotResponse => ({
  participantId,
  name: participantId === "u1" ? "Guest C" : participantId,
  available: windows.length > 0,
  windows,
});

// Person A can make the first slot from 16:00 to 17:00 only and the second not at all. Guest C
// answered behind the general link and can make both whole. Person B has not answered.
const narrowed = {
  start: Temporal.Instant.from("2026-09-17T14:00:00Z"),
  end: Temporal.Instant.from("2026-09-17T15:00:00Z"),
};
const availability = {
  minDurationMinutes: null,
  slots: [
    toAnsweredSlot(s1, [answer("p1", [narrowed]), answer("u1", [s1])]),
    toAnsweredSlot(s2, [answer("p1", []), answer("u1", [s2])]),
  ],
};

const K_NARROWED = windowKey({ slotId: "s1", ...narrowed });
const K_S1 = windowKey({ slotId: "s1", ...s1 });
const K_S2 = windowKey({ slotId: "s2", ...s2 });

const load = (search = "") =>
  loader({ request: new Request(`${url}${search ? `?${search}` : ""}`), params });

// A Sitzungstag on Monday.
const monday = { id: "st1", weekday: 1 as const, hours: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(judge);
  vi.mocked(getAppointment).mockResolvedValue(open);
  vi.mocked(readAvailability).mockResolvedValue(availability);
  vi.mocked(listGuests).mockResolvedValue(guests);
  vi.mocked(getHearingSchedule).mockResolvedValue({ hours: null, sitzungstage: [] });
});

describe("Zeitfenster überprüfen loader", () => {
  it("requires the richter role", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(forbidden);

    await expect(load()).rejects.toBe(forbidden);
    expect(getAppointment).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown appointment or one of another judge", async () => {
    vi.mocked(getAppointment).mockResolvedValue(undefined);

    expect(await callLoader(loader, { request: new Request(url), params })).toMatchObject({
      thrown: true,
      status: 404,
    });
    expect(getAppointment).toHaveBeenCalledWith({ db: true }, "1", "a1");
  });

  it.each(["draft", "confirmed"] as const)(
    "sends a %s appointment back to its detail page",
    async (status) => {
      vi.mocked(getAppointment).mockResolvedValue({ ...open, status });

      expect(await callLoader(loader, { request: new Request(url), params })).toMatchObject({
        thrown: true,
        location: "/overview/a1",
      });
    },
  );

  it("lists what the answers of everyone leave, each row leading to its Startzeit", async () => {
    const result = await load();

    expect(result.rows).toEqual([
      {
        key: K_NARROWED,
        date: "Donnerstag, 17. September 2026",
        time: "16:00 bis 17:00",
        href: `/overview/a1/select/startzeit?fenster=${K_NARROWED}`,
      },
    ]);
    expect(result.badges).toEqual([
      "Teilnahmepflicht: Alle (3)",
      "Zeitliche Präferenz: Keine",
      "Mindestdauer: Keine",
    ]);
    expect(result.filterHref).toBe("/overview/a1/select/filter");
    // Person B has not answered.
    expect(result.unanswered).toBe(1);
  });

  it("counts only the ticked people and carries the filters on", async () => {
    const result = await load("pflicht=&pflicht=u1&pflicht=p2&zeit=nachmittags");

    expect(result.rows.map(({ key, time }) => [key, time])).toEqual([
      [windowKey({ slotId: "s1", ...s1 }), "15:30 bis 18:00"],
      [
        windowKey({
          slotId: "s2",
          start: Temporal.Instant.from("2026-09-21T10:00:00Z"),
          end: s2.end,
        }),
        "12:00 bis 13:00",
      ],
    ]);
    expect(result.rows[0]?.href).toBe(
      `/overview/a1/select/startzeit?fenster=${K_S1}&pflicht=u1&pflicht=p2&zeit=nachmittags`,
    );
    expect(result.badges[0]).toBe("Teilnahmepflicht: 2 von 3");
    expect(result.filterHref).toBe(
      "/overview/a1/select/filter?pflicht=u1&pflicht=p2&zeit=nachmittags",
    );
    expect(result.unanswered).toBe(1);
  });

  it("leaves the slots whole when nobody is ticked", async () => {
    const result = await load("pflicht=");

    expect(result.rows.map(({ key }) => key)).toEqual([K_S1, K_S2]);
    expect(result.badges[0]).toBe("Teilnahmepflicht: 0 von 3");
    expect(result.unanswered).toBe(0);
  });

  it("keeps only Sitzungstage by default when the judge has some", async () => {
    // Monday is a Sitzungstag.
    vi.mocked(getHearingSchedule).mockResolvedValue({
      hours: null,
      sitzungstage: [monday],
    });

    const result = await load("pflicht=u1");
    expect(result.rows.map(({ key }) => key)).toEqual([K_S2]);
    expect(result.badges).toContain("Wochentag: Sitzungstage");

    const all = await load("pflicht=u1&wochentag=alle");
    expect(all.rows.map(({ key }) => key)).toEqual([K_S1, K_S2]);
    expect(all.badges).toContain("Wochentag: Alle");
  });

  it("falls back to the defaults for made-up filters", async () => {
    const result = await load("pflicht=someone-else&zeit=abends&wochentag=x");

    // Nobody known is ticked, so the slots are whole, on any time of day.
    expect(result.rows.map(({ key }) => key)).toEqual([K_S1, K_S2]);
    expect(result.badges[1]).toBe("Zeitliche Präferenz: Keine");
  });

  it("hides windows shorter than the Mindestdauer", async () => {
    const result = await load("stunden=1&minuten=30");

    expect(result.rows).toEqual([]);
    expect(result.badges).toContain("Mindestdauer: 1:30 Std.");
  });

  it("sends a Mindestdauer that is no duration to the filter page", async () => {
    expect(
      await callLoader(loader, {
        request: new Request(`${url}?zeit=vormittags&minuten=75`),
        params,
      }),
    ).toMatchObject({
      thrown: true,
      location: "/overview/a1/select/filter?zeit=vormittags&minuten=75",
    });
  });
});

function renderPage(initialEntry = "/overview/a1/select") {
  const Stub = createRoutesStub([
    { path: "/overview/:appointmentId/select", Component: ReviewWindows, loader },
  ]);
  render(<Stub initialEntries={[initialEntry]} />);
}

describe("ReviewWindows", () => {
  it("shows the filters, the windows and how many have not answered", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Überprüfen Sie die Zeitfenster" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Zur Terminanfrage" })).toHaveAttribute(
      "href",
      "/overview/a1",
    );
    expect(
      within(screen.getByRole("list", { name: "Filter" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Teilnahmepflicht: Alle (3)", "Zeitliche Präferenz: Keine", "Mindestdauer: Keine"]);
    expect(screen.getByRole("link", { name: "Filter bearbeiten" })).toHaveAttribute(
      "href",
      "/overview/a1/select/filter",
    );
    expect(screen.getByText("1 Person hat noch nicht geantwortet.")).toBeVisible();

    const table = screen.getByRole("table", { name: "Zeitfenster" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Datum", "Uhrzeit", "Aktionen"]);
    expect(
      within(table).getByRole("link", {
        name: "Termin auswählen: Donnerstag, 17. September 2026, 16:00 bis 17:00",
      }),
    ).toHaveAttribute("href", `/overview/a1/select/startzeit?fenster=${K_NARROWED}`);
  });

  it("says when no window is left and links to the filters", async () => {
    renderPage("/overview/a1/select?stunden=2");

    expect(
      await screen.findByText("Keine Zeitfenster für diese Filterauswahl verfügbar."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Filter anpassen" })).toHaveAttribute(
      "href",
      "/overview/a1/select/filter?stunden=2",
    );
    expect(screen.queryByRole("link", { name: /^Termin auswählen/ })).not.toBeInTheDocument();
  });

  it("does not mention people without an answer when everyone answered", async () => {
    renderPage("/overview/a1/select?pflicht=p1&pflicht=u1");

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText(/noch nicht geantwortet/)).not.toBeInTheDocument();
  });
});
