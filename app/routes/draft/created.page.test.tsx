import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getAppointment } from "~/adapters/appointments/appointments.server";
import { listGuests } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";

import CreateTerminCreated, { loader } from "./created";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/invitations.server", () => ({
  listGuests: vi.fn(),
  findInvitee: vi.fn(),
  recordInvitation: vi.fn(),
}));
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
  responseDeadline: "2026-11-30",
  slots: [
    { id: "s1", start: new Date("2026-09-17T08:00:00Z"), end: new Date("2026-09-17T09:00:00Z") },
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
    vi.mocked(listGuests).mockResolvedValue([
      {
        id: "p1",
        email: "person.a@example.com",
        safeId: "DE.Example.1",
        name: "Person A",
        invitations: [],
      },
    ]);
  });

  it("confirms the Terminumfrage in an info banner, with the sidebar and a link to the overview", async () => {
    renderPage();

    const banner = await screen.findByRole("heading", {
      level: 1,
      name: "Sie haben die Terminumfrage erstellt.",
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
      "Optional: Teilen Sie den Link zur Terminumfrage mit Verfahrensbeteiligten ohne E-Mail-Adresse.",
      "Halten Sie sich die vorgeschlagenen Zeitfenster bis zum Rückmeldedatum am Montag, 30. November 2026, 23:59 Uhr frei.",
      "Sie erhalten eine Benachrichtigung, sobald alle Verfahrensbeteiligten geantwortet haben.",
      "Wählen Sie einen passenden Termin und informieren Sie alle Verfahrensbeteiligten ohne E-Mail-Adresse und Ihre Servicestelle.",
    ]);
    expect(
      within(list).getByText("Der Verhandlungstermin-Finder enthält keine formelle Ladung."),
    ).toBeVisible();
  });

  it("offers the link to share with a copy button in the first step", async () => {
    renderPage();

    const step = (
      await screen.findByRole("heading", { name: /^Optional: Teilen Sie den Link/ })
    ).closest("li")!;
    expect(
      within(step).getByText("Erwähnen Sie, bis wann Sie sich eine Rückmeldung wünschen."),
    ).toBeVisible();
    expect(within(step).getByRole("link", { name: /umfrage\/tok1/ })).toHaveAttribute(
      "href",
      "http://localhost/verhandlungstermin-finder/umfrage/tok1",
    );
    expect(
      within(step).getByRole("button", { name: "Link zur Terminumfrage kopieren" }),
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
    ).toEqual(["Donnerstag, 17. September 202610:00 bis 11:00"]);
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
      "/overview/a1/terminumfrage.ics",
    );
  });

  it("asks only to keep the windows free when the Terminumfrage has no Rückmeldedatum", async () => {
    vi.mocked(getAppointment).mockResolvedValue({ ...appointment, responseDeadline: null });

    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 3,
        name: "Halten Sie sich die vorgeschlagenen Zeitfenster frei.",
      }),
    ).toBeVisible();
  });

  it("lets the judge invite the guests before the next steps", async () => {
    renderPage();

    const list = await screen.findByRole("region", { name: "Verfahrensbeteiligte" });
    expect(within(list).getByRole("heading", { level: 2 })).toHaveTextContent(
      "Verfahrensbeteiligte",
    );
    expect(
      within(list).getByText(/^Senden Sie jeder Person ihren persönlichen Link/),
    ).toBeVisible();
    const actions = within(list).getByRole("group", { name: "Person A einladen" });
    expect(within(actions).getByRole("button", { name: "Per E-Mail" })).toHaveAttribute(
      "value",
      "invite-email:p1",
    );
    expect(within(actions).getByRole("button", { name: "Per ERV" })).toBeVisible();
    const pdf = within(actions).getByRole("link", { name: "PDF für ERV" });
    expect(pdf).toHaveAttribute("href", "/overview/a1/verfahrensbeteiligte/p1/erv.pdf");
    expect(pdf).toHaveAttribute("download");
    expect(within(actions).getByRole("button", { name: "Als eingeladen markieren" })).toBeVisible();
    expect(within(list).getByText("Nicht eingeladen")).toBeVisible();

    const steps = screen.getByRole("heading", { level: 2, name: "Nächste Schritte" });
    expect(list.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("leaves out the guest section when no guests were listed", async () => {
    vi.mocked(listGuests).mockResolvedValue([]);

    renderPage();

    await screen.findByRole("heading", { level: 2, name: "Nächste Schritte" });
    expect(screen.queryByRole("heading", { name: "Verfahrensbeteiligte" })).toBeNull();
  });

  it("shows the guests of a closed survey without invite buttons", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "confirmed",
      universalToken: "tok1",
      aktenzeichen: "574 C 65412/26",
      slots: [],
    });

    renderPage();

    expect(await screen.findByText("Nicht eingeladen")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Als eingeladen markieren" })).toBeNull();
    expect(screen.queryByRole("link", { name: "PDF für ERV" })).toBeNull();
  });

  it("offers the ERV PDF only for a guest with a SAFE-ID", async () => {
    vi.mocked(listGuests).mockResolvedValue([
      { id: "p1", email: "person.a@example.com", safeId: null, name: "Person A", invitations: [] },
    ]);

    renderPage();

    const actions = await screen.findByRole("group", { name: "Person A einladen" });
    expect(within(actions).getByRole("button", { name: "Per E-Mail" })).toBeVisible();
    expect(within(actions).queryByRole("link", { name: "PDF für ERV" })).toBeNull();
  });
});
