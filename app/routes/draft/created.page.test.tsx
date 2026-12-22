import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getAppointment } from "~/adapters/appointments/appointments.server";
import { listGuests } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";

import CreateTerminCreated, { loader } from "./created";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/invitations.server", () => ({ listGuests: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const renderPage = () => {
  const Stub = createRoutesStub([
    { path: "/overview/:appointmentId/created", Component: CreateTerminCreated, loader },
  ]);
  render(<Stub initialEntries={["/overview/a1/created"]} />);
};

// 10:00 and 11:00 Berlin time in summer are 08:00 and 09:00 UTC.
const appointment = {
  id: "a1",
  status: "open" as const,
  universalToken: "tok1",
  aktenzeichen: "574 C 65412/26",
  responseDeadline: Temporal.PlainDate.from("2026-11-30"),
  slots: [
    {
      id: "s1",
      start: Temporal.Instant.from("2026-09-17T08:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T09:00:00Z"),
    },
  ],
};

describe("CreateTerminCreated", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue({
      id: "1",
      name: "Judge A",
      email: "judge.a@example.com",
      roles: ["richter"],
    });
    vi.mocked(getAppointment).mockResolvedValue(appointment);
    vi.mocked(listGuests).mockResolvedValue([]);
  });

  it("confirms the Terminanfrage in an info banner, with the sidebar and a link to the overview", async () => {
    renderPage();

    const banner = await screen.findByRole("heading", {
      level: 1,
      name: "Sie haben die Terminanfrage erstellt.",
    });
    expect(banner.closest(".kern-alert")).toHaveClass("kern-alert--info");
    expect(screen.getByRole("navigation", { name: "Bereiche" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Zur Übersicht" })).toHaveAttribute(
      "href",
      "/overview",
    );
    expect(screen.queryByRole("link", { name: "Nächste Schritte" })).toBeNull();
  });

  it("lists the four next steps in order", async () => {
    renderPage();

    const list = (
      await screen.findByRole("heading", { level: 2, name: "Nächste Schritte" })
    ).closest("section")!;
    expect(
      within(list)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "Halten Sie sich die vorgeschlagenen Zeitfenster bis zum Rückmeldedatum am Montag, 30. November 2026, 23:59 Uhr frei.",
      "Optional: Teilen Sie den Link zur Terminanfrage mit Verfahrensbeteiligten ohne E-Mail-Adresse.",
      "Sie erhalten eine Benachrichtigung, sobald alle Ihre Anfrage beantwortet haben oder das Rückmeldedatum erreicht wurde.",
      "Wählen Sie einen passenden Termin und informieren Sie alle Verfahrensbeteiligten und Ihre Servicestelle.",
    ]);
    expect(
      within(list).getByText("Der Verhandlungstermin-Finder enthält keine formelle Ladung."),
    ).toBeVisible();
  });

  it("offers the link to share with a copy button in the second step", async () => {
    renderPage();

    const step = (
      await screen.findByRole("heading", { name: /^Optional: Teilen Sie den Link/ })
    ).closest("li")!;
    expect(
      within(step).getByText("Erwähnen Sie, bis wann Sie sich eine Rückmeldung wünschen."),
    ).toBeVisible();
    expect(within(step).getByRole("link", { name: /anfrage\/tok1/ })).toHaveAttribute(
      "href",
      "http://localhost/verhandlungstermin-finder/anfrage/tok1",
    );
    expect(
      within(step).getByRole("button", { name: "Link zur Terminanfrage kopieren" }),
    ).toBeVisible();
  });

  it("lists the windows to keep free and offers to save them in the calendar", async () => {
    renderPage();

    const step = (
      await screen.findByRole("heading", { level: 3, name: /^Halten Sie sich/ })
    ).closest("li")!;
    const table = within(step).getByRole("table", { name: "Zeitfenster" });
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual(["17. September 2026, Donnerstag10:00 bis 11:00"]);
    expect(
      within(step).getByRole("heading", {
        level: 4,
        name: "Terminblocker im Kalender speichern - Optional",
      }),
    ).toBeVisible();
    expect(within(step).getByRole("link", { name: "Kalender abonnieren" })).toHaveAttribute(
      "href",
      "/kalender-abonnieren",
    );
    expect(within(step).getByRole("link", { name: "Termindatei herunterladen" })).toHaveAttribute(
      "href",
      "/overview/a1/terminanfrage.ics",
    );
  });

  it("asks only to keep the windows free when the Terminanfrage has no Rückmeldedatum", async () => {
    vi.mocked(getAppointment).mockResolvedValue({ ...appointment, responseDeadline: null });

    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 3,
        name: "Halten Sie sich die vorgeschlagenen Zeitfenster frei.",
      }),
    ).toBeVisible();
  });

  it("says how many guests were invited by e-mail and through the ERV", async () => {
    const at = Temporal.Now.instant();
    vi.mocked(listGuests).mockResolvedValue([
      {
        id: "p1",
        email: "person.a@example.com",
        safeId: null,
        name: "Person A",
        invitations: [{ channel: "email", at, status: "sent" }],
      },
      {
        id: "p2",
        email: "person.b@example.com",
        safeId: "DE.Example.1",
        name: "Person B",
        invitations: [
          { channel: "erv", at, status: "pending" },
          { channel: "email", at, status: "sent" },
        ],
      },
    ]);

    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Sie haben die Terminanfrage erstellt und zwei Verfahrensbeteiligte wurden per E-Mail und eine über das ERV eingeladen.",
      }),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    // The app invites by itself: there is nothing left to invite on this page.
    expect(screen.queryByRole("button", { name: /einladen|eingeladen markieren/i })).toBeNull();
    expect(screen.queryByRole("region", { name: "Verfahrensbeteiligte" })).toBeNull();
  });

  it("names the guests whose invitation failed and leads to where to send it again", async () => {
    const at = Temporal.Now.instant();
    vi.mocked(listGuests).mockResolvedValue([
      {
        id: "p1",
        email: "person.a@example.com",
        safeId: null,
        name: "Person A",
        invitations: [{ channel: "email", at, status: "failed" }],
      },
    ]);

    renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("kern-alert--warning");
    expect(alert).toHaveTextContent("Die Einladung an Person A konnte nicht gesendet werden.");
    expect(within(alert).getByRole("link", { name: "Zur Terminanfrage" })).toHaveAttribute(
      "href",
      "/overview/a1#verfahrensbeteiligte",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Sie haben die Terminanfrage erstellt." }),
    ).toBeVisible();
  });

  it("names several guests whose invitations failed in one alert", async () => {
    const at = Temporal.Now.instant();
    vi.mocked(listGuests).mockResolvedValue(
      ["Person A", "Person B"].map((name, index) => ({
        id: `p${index}`,
        email: null,
        safeId: "DE.Example.1",
        name,
        invitations: [{ channel: "erv", at, status: "failed" as const }],
      })),
    );

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Die Einladungen an Person A, Person B konnten nicht gesendet werden.",
    );
  });
});
