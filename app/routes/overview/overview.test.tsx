import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import { listAppointments } from "~/adapters/appointments/appointments.server";
import { requireUser } from "~/adapters/session/session";
import { hasCompletedSetup } from "~/adapters/users/richter.server";

import Overview, { loader } from "./overview";

vi.mock("~/adapters/appointments/appointments.server", () => ({ listAppointments: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));
vi.mock("~/adapters/users/richter.server", () => ({ hasCompletedSetup: vi.fn() }));
vi.mock("~/adapters/session/session", () => ({
  requireUser: vi.fn().mockResolvedValue({
    id: "u1",
    name: "Judge A",
    email: "judge.a@example.com",
    roles: ["richter"],
  }),
}));

function renderPage(url = "/overview") {
  const Stub = createRoutesStub([
    { path: "/overview", Component: Overview, loader },
    { path: "/overview/:appointmentId/confirm", Component: () => <h1>Bestätigung</h1> },
    { path: "/overview/new", Component: () => <h1>Neu</h1> },
    { path: "/einrichtung", Component: () => <h1>Einrichtung</h1> },
  ]);
  return render(<Stub initialEntries={[url]} />);
}

const slot = {
  start: Temporal.Instant.from("2099-11-09T14:30:00Z"),
  end: Temporal.Instant.from("2099-11-09T15:30:00Z"),
};

const summary = (
  id: string,
  status: "open" | "confirmed" | "draft",
  responseDeadline: string | null,
) => ({
  id,
  aktenzeichen: `574 C ${id}/26`,
  courtCode: null,
  responseDeadline: responseDeadline ? Temporal.PlainDate.from(responseDeadline) : null,
  status,
  confirmedSlot: status === "confirmed" ? slot : null,
  responses: 0,
  allAnswered: false,
});
const badgeOf = async (aktenzeichen: string) => {
  const row = (await screen.findByRole("cell", { name: aktenzeichen })).closest("tr");
  return row?.querySelector(".kern-badge");
};
const statusOf = async (aktenzeichen: string) => {
  const row = (await screen.findByRole("cell", { name: aktenzeichen })).closest("tr")!;
  return within(row).getAllByRole("cell")[1]!.textContent;
};

describe("Overview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hasCompletedSetup).mockResolvedValue(true);
  });

  describe("setup", () => {
    it("sends a judge who has not finished the setup there", async () => {
      vi.mocked(hasCompletedSetup).mockResolvedValue(false);
      vi.mocked(listAppointments).mockResolvedValue([]);
      renderPage();

      expect(await screen.findByRole("heading", { name: "Einrichtung" })).toBeVisible();
      expect(hasCompletedSetup).toHaveBeenCalledWith({ db: true }, "u1");
      expect(listAppointments).not.toHaveBeenCalled();
    });

    it("shows the overview to a judge who finished it", async () => {
      vi.mocked(listAppointments).mockResolvedValue([]);
      renderPage();

      expect(await screen.findByRole("link", { name: /Terminanfrage erstellen/ })).toBeVisible();
    });

    it("sends an administrator who is no judge on to the administration", async () => {
      vi.mocked(requireUser).mockResolvedValueOnce({
        id: "a1",
        name: "Admin A",
        email: "admin.a@example.com",
        roles: ["admin"],
      });
      const outcome = await callLoader(loader, {
        request: new Request("http://localhost/overview"),
      });
      expect(outcome).toMatchObject({ status: 302, location: "/admin" });
      expect(hasCompletedSetup).not.toHaveBeenCalled();
      expect(listAppointments).not.toHaveBeenCalled();
    });

    it("sends an administrator who is also a judge through the setup like any judge", async () => {
      vi.mocked(hasCompletedSetup).mockResolvedValue(false);
      vi.mocked(requireUser).mockResolvedValueOnce({
        id: "a1",
        name: "Admin A",
        email: "admin.a@example.com",
        roles: ["admin", "richter"],
      });
      const outcome = await callLoader(loader, {
        request: new Request("http://localhost/overview"),
      });
      expect(outcome).toMatchObject({ status: 302, location: "/einrichtung" });
    });
  });

  it("lists the user's appointments with their status, sorted by status", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: null,
        status: "draft",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "b",
        aktenzeichen: "574 C 2/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "c",
        aktenzeichen: "574 C 3/26",
        courtCode: null,
        responseDeadline: null,
        status: "confirmed",
        confirmedSlot: slot,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "d",
        aktenzeichen: "574 C 4/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 3,
        allAnswered: true,
      },
    ]);

    renderPage();

    const rows = (await screen.findAllByRole("row")).slice(1);
    const cells = rows.map((row) =>
      within(row)
        .getAllByRole("cell")
        .slice(0, 2)
        .map((cell) => cell.textContent),
    );
    expect(cells).toEqual([
      ["574 C 4/26", "Alle haben ihre Verfügbarkeiten angegeben"],
      ["574 C 2/26", "0 Rückmeldungen"],
      ["574 C 3/26", expect.stringMatching(/^\p{L}+, 9\. November 2099 um 15:30$/u)],
      ["574 C 1/26", "Entwurf"],
    ]);
    expect(listAppointments).toHaveBeenCalledWith({ db: true }, "u1");
  });

  it("links drafts to the form and all other states to their detail page", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: null,
        status: "draft",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "b",
        aktenzeichen: "574 C 2/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "c",
        aktenzeichen: "574 C 3/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "d",
        aktenzeichen: "574 C 4/26",
        courtCode: null,
        responseDeadline: null,
        status: "confirmed",
        confirmedSlot: slot,
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage();

    const links = await screen.findAllByRole("link", { name: /öffnen$/ });
    const hrefs = Object.fromEntries(
      links.map((link) => [link.textContent, link.getAttribute("href")]),
    );
    expect(hrefs).toEqual({
      "Terminanfrage 574 C 1/26 öffnen": "/overview/new?entwurf=a",
      "Terminanfrage 574 C 2/26 öffnen": "/overview/b",
      "Terminanfrage 574 C 3/26 öffnen": "/overview/c",
      "Terminanfrage 574 C 4/26 öffnen": "/overview/d",
    });
  });

  it("names the court under the Aktenzeichen, when the Terminanfrage has one", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 1/26",
        courtCode: "B2402",
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "b",
        aktenzeichen: "574 C 2/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage();

    expect(
      await screen.findByRole("cell", { name: "574 C 1/26 Amtsgericht Biberach an der Riß" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "574 C 2/26" })).toBeInTheDocument();
  });

  it("renders a striped table with an action column and one open button per row", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage();

    const table = await screen.findByRole("table", { name: "Terminanfragen" });
    expect(table).toHaveClass("kern-table--striped");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Aktenzeichen", "Status", "Aktionen"]);
    const row = within(table).getByRole("cell", { name: "574 C 1/26" }).closest("tr")!;
    expect(
      within(row).getByRole("link", { name: "Terminanfrage 574 C 1/26 öffnen" }),
    ).toBeVisible();
    // The Aktenzeichen itself is plain text, the button is the only way in.
    expect(within(row).getAllByRole("link")).toHaveLength(1);
  });

  it("says there are none, without table, sorting or filter, when there are no appointments", async () => {
    vi.mocked(listAppointments).mockResolvedValue([]);

    renderPage();

    expect(await screen.findByRole("link", { name: "Terminanfrage erstellen" })).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Sortieren")).not.toBeInTheDocument();
    expect(screen.getByText("Sie haben keine Terminanfrage.")).toBeVisible();
  });

  it("shows a different message when the filter matches nothing", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage("/overview?filter=draft");

    expect(await screen.findByText("Keine Terminanfragen für diesen Filter.")).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    // The filter stays, so it can be changed.
    expect(screen.getByLabelText("Status")).toHaveValue("draft");
  });

  it("sorts by status by default", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 9/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 2,
        allAnswered: true,
      },
      {
        id: "b",
        aktenzeichen: "574 C 2/26",
        courtCode: null,
        responseDeadline: null,
        status: "draft",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage();
    const byStatus = await screen.findAllByRole("cell", { name: /^574 C/ });
    expect(byStatus.map((cell) => cell.textContent)).toEqual(["574 C 9/26", "574 C 2/26"]);
    expect(screen.getByLabelText("Sortieren")).toHaveValue("status");
  });

  it("puts an edit icon on drafts and a history icon on appointments that are over", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: null,
        status: "draft",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "b",
        aktenzeichen: "574 C 2/26",
        courtCode: null,
        responseDeadline: null,
        status: "confirmed",
        confirmedSlot: {
          start: Temporal.Instant.from("2001-11-12T12:30:00Z"),
          end: Temporal.Instant.from("2001-11-12T14:00:00Z"),
        },
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage();
    expect((await badgeOf("574 C 1/26"))?.querySelector(".kern-icon--edit")).not.toBeNull();
    expect((await badgeOf("574 C 2/26"))?.querySelector(".a2j-icon--history")).not.toBeNull();
  });

  it("counts the answers of an open Terminanfrage in its badge", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      { ...summary("1", "open", null), responses: 1 },
      { ...summary("2", "open", null), responses: 2 },
    ]);

    renderPage();

    expect(await statusOf("574 C 1/26")).toBe("1 Rückmeldung");
    expect(await statusOf("574 C 2/26")).toBe("2 Rückmeldungen");
  });

  it("offers the filter options in the order of the status sort", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage();

    const filter = await screen.findByLabelText("Status");
    expect(
      within(filter)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "Alle Status",
      "Alle haben ihre Verfügbarkeiten angegeben",
      "Rückmeldedatum erreicht",
      "Offen für Rückmeldungen",
      "Bestätigter Termin",
      "Entwurf",
      "Vergangener Termin",
    ]);
  });

  it("reads the sort and filter from the URL and shows them in the selects", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 10/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "b",
        aktenzeichen: "574 C 2/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "c",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: null,
        status: "draft",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage("/overview?sort=aktenzeichen&filter=open");

    const cells = await screen.findAllByRole("cell", { name: /^574 C/ });
    expect(cells.map((cell) => cell.textContent)).toEqual(["574 C 2/26", "574 C 10/26"]);
    expect(screen.getByLabelText("Sortieren")).toHaveValue("aktenzeichen");
    expect(screen.getByLabelText("Status")).toHaveValue("open");
  });

  it("ignores unknown sort and filter values", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage("/overview?sort=bogus&filter=bogus");

    expect(await screen.findByRole("cell", { name: "574 C 1/26" })).toBeVisible();
    expect(screen.getByLabelText("Sortieren")).toHaveValue("status");
    expect(screen.getByLabelText("Status")).toHaveValue("none");
  });

  it("applies a changed select right away", async () => {
    vi.mocked(listAppointments).mockResolvedValue([
      {
        id: "a",
        aktenzeichen: "574 C 1/26",
        courtCode: null,
        responseDeadline: null,
        status: "open",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
      {
        id: "b",
        aktenzeichen: "574 C 2/26",
        courtCode: null,
        responseDeadline: null,
        status: "draft",
        confirmedSlot: null,
        responses: 0,
        allAnswered: false,
      },
    ]);

    renderPage();
    await userEvent.selectOptions(await screen.findByLabelText("Status"), "draft");

    expect(await screen.findByRole("cell", { name: "574 C 2/26" })).toBeVisible();
    expect(screen.queryByRole("cell", { name: "574 C 1/26" })).not.toBeInTheDocument();
  });

  it("offers the sidebar with the overview, the calendar, the calendar subscription and the settings linked", async () => {
    vi.mocked(listAppointments).mockResolvedValue([]);

    renderPage();

    const nav = await screen.findByRole("navigation", { name: "Bereiche" });
    expect(within(nav).getByRole("link", { name: "Übersicht" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      within(nav)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Übersicht", "Kalender", "Kalender abonnieren", "Einstellungen"]);
    expect(within(nav).getAllByRole("link")).toHaveLength(4);
  });

  it("shows the report-problem button once, at the width of the content column", async () => {
    vi.mocked(listAppointments).mockResolvedValue([]);

    const { container } = renderPage();

    const button = await screen.findByRole("button", { name: "Problem mit dieser Seite melden" });
    expect(screen.getAllByRole("button", { name: "Problem mit dieser Seite melden" })).toHaveLength(
      1,
    );
    expect(button.closest(".kern-grid-col")).toHaveClass("kern-col-xl-10");
    expect(container.querySelector(".overview__content")).not.toContainElement(button);
  });
  describe("Rückmeldedatum", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("marks an open Terminanfrage whose Rückmeldedatum is over", async () => {
      vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
      // 00:00 on 1 December in Berlin.
      vi.setSystemTime(new Date("2026-11-30T23:00:00Z"));
      vi.mocked(listAppointments).mockResolvedValue([
        summary("1", "open", "2026-11-30"),
        summary("2", "open", "2026-12-01"),
        summary("3", "open", null),
      ]);

      renderPage();

      expect(await statusOf("574 C 1/26")).toBe("Rückmeldedatum erreicht");
      expect(await statusOf("574 C 2/26")).toBe("0 Rückmeldungen");
      expect(await statusOf("574 C 3/26")).toBe("0 Rückmeldungen");
    });

    it("keeps an open Terminanfrage open until 23:59 on the Rückmeldedatum", async () => {
      vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
      vi.setSystemTime(new Date("2026-11-30T22:59:00Z"));
      vi.mocked(listAppointments).mockResolvedValue([summary("1", "open", "2026-11-30")]);

      renderPage();

      expect(await statusOf("574 C 1/26")).toBe("0 Rückmeldungen");
    });

    it("does not change the status of drafts and confirmed Termine", async () => {
      vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
      vi.setSystemTime(new Date("2099-01-01T12:00:00Z"));
      vi.mocked(listAppointments).mockResolvedValue([
        summary("1", "draft", "2026-11-30"),
        summary("2", "confirmed", "2026-11-30"),
      ]);

      renderPage();

      expect(await statusOf("574 C 1/26")).toBe("Entwurf");
      expect(await statusOf("574 C 2/26")).toMatch(/^\p{L}+, \d+\. \p{L}+ \d{4} um \d\d:\d\d$/u);
    });
  });
});
