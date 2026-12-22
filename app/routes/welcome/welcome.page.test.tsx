import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionUser } from "~/adapters/session/session";

import Welcome, { loader } from "./welcome";

vi.mock("~/adapters/session/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("~/lib/auth/auth.server", () => ({
  getAuth: () => ({ handler: vi.fn() }),
  RATE_LIMITED_ERROR: "RATE_LIMITED",
}));
vi.mock("~/lib/infra/logging", async () => (await import("~tests/logging")).loggingMock());

async function renderPage(url = "/") {
  const Stub = createRoutesStub([{ path: "/", Component: Welcome, loader }]);
  render(<Stub initialEntries={[url]} />);
  await screen.findByRole("heading", { level: 1, name: "Verhandlungstermin-Finder" });
}

const user = { id: "user-a", name: "Person A", email: "person.a@example.com", roles: ["klaeger"] };

describe("Welcome", () => {
  beforeEach(() => {
    vi.mocked(getSessionUser).mockResolvedValue(null);
  });

  it("shows the login form and the breadcrumb without an Übersicht crumb", async () => {
    await renderPage();
    expect(screen.getByLabelText("E‑Mail-Adresse")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anmelden" })).toBeInTheDocument();
    const breadcrumb = screen.getByRole("navigation", { name: "Brotkrumen" });
    expect(within(breadcrumb).getByText("Verhandlungstermin-Finder")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(breadcrumb).queryByText("Übersicht")).not.toBeInTheDocument();
  });

  it("names the login form, so the field and the button are announced as one group", async () => {
    await renderPage();
    const form = screen.getByRole("form", { name: "Beim Verhandlungstermin-Finder anmelden" });
    expect(within(form).getByRole("textbox", { name: "E‑Mail-Adresse" })).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Anmelden" })).toBeInTheDocument();
  });

  it("introduces the service in one sentence, without a full stop as in the design", async () => {
    await renderPage();
    expect(
      screen.getByText(
        "Der Verhandlungstermin-Finder vereinfacht die Terminkoordination zwischen Gericht und Verfahrensbeteiligten",
      ),
    ).toBeInTheDocument();
  });

  it("collapses the pilot notice by default and describes the invitation-only pilot", async () => {
    await renderPage();
    const summary = screen.getByText(
      "Der Onlinedienst befindet sich in der Erprobung (Pilotprojekt)",
    );
    const details = summary.closest("details");
    expect(details).not.toHaveAttribute("open");
    expect(details).toHaveTextContent(
      "Verfahrensbeteiligte können den Onlinedienst aktuell nur auf Einladung nutzen.",
    );
  });

  it("lists the four steps in order, as paragraphs rather than headings", async () => {
    await renderPage();
    const section = screen.getByRole("heading", { name: "Der Ablauf" }).closest("section")!;
    const steps = within(section).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      "Das Gericht erstellt die Terminanfrage",
      "Verfahrensbeteiligte teilen ihre Verfügbarkeiten",
      "Das Gericht wählt einen passenden Termin aus",
      "Die Servicestelle verschickt die Ladung",
    ]);
    expect(within(section).getAllByRole("heading")).toHaveLength(1);
    expect(within(section).getByText("Das Gericht erstellt die Terminanfrage").tagName).toBe("P");
  });

  it("invites visitors to take part in the research, in an information notice", async () => {
    await renderPage();
    const title = screen.getByRole("heading", {
      level: 2,
      name: "Gestalten Sie die digitalen Angebote der Justiz mit",
    });
    const notice = title.closest(".a2j-inline-notice")!;
    expect(notice).toHaveClass("a2j-inline-notice--information");
    expect(
      within(notice as HTMLElement).getByRole("link", { name: "Jetzt für die Teilnahme anmelden" }),
    ).toHaveAttribute("href", "https://service.justiz.de/feedback");
  });

  it("has no feedback box", async () => {
    await renderPage();
    expect(screen.queryByText("Hat Ihnen diese Seite geholfen?")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ja" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nein" })).not.toBeInTheDocument();
  });

  it("shows a yellow warning alert for an invalid or expired sign-in link", async () => {
    await renderPage("/?error=INVALID_TOKEN");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("kern-alert--warning");
    expect(alert).not.toHaveClass("kern-alert--danger");
    expect(within(alert).getByText("Ihr Anmelde-Link ist abgelaufen.")).toBeInTheDocument();
    expect(
      within(alert).getByText(
        "Fordern Sie einen neuen Anmelde-Link an. Ihr Anmelde-Link ist nur 5 Minuten gültig und kann nur einmal verwendet werden.",
      ),
    ).toBeInTheDocument();
  });

  it("offers to request a new sign-in link after an invalid link", async () => {
    await renderPage("/?error=INVALID_TOKEN");
    expect(screen.getByRole("button", { name: "Anmelde-Link anfordern" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anmelden" })).not.toBeInTheDocument();
  });

  it("says so when a sign-in link was opened too often from one address", async () => {
    await renderPage("/?error=RATE_LIMITED");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "Es wurden zu viele Anfragen gestellt. Bitte versuchen Sie es in einigen Minuten erneut.",
    );
    expect(screen.queryByText("Ihr Anmelde-Link ist abgelaufen.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anmelden" })).toBeInTheDocument();
  });

  it("shows no sign-in link alert without an error", async () => {
    await renderPage();
    expect(screen.queryByText("Ihr Anmelde-Link ist abgelaufen.")).not.toBeInTheDocument();
  });

  describe("for a signed-in user", () => {
    beforeEach(() => {
      vi.mocked(getSessionUser).mockResolvedValue(user as never);
    });

    it("shows a link to the overview instead of the login form", async () => {
      await renderPage();
      const main = screen.getByRole("main");
      const breadcrumb = within(main).getByRole("navigation", { name: "Brotkrumen" });
      const link = within(main).getByRole("link", { name: "Zum Verhandlungstermin-Finder" });
      expect(breadcrumb.contains(link)).toBe(false);
      expect(link).toHaveAttribute("href", "/overview");
      expect(screen.queryByLabelText("E‑Mail-Adresse")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Anmelden" })).not.toBeInTheDocument();
    });

    it("shows who is signed in with a logout button", async () => {
      await renderPage();
      expect(screen.getByText("person.a@example.com")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Abmelden" })).toBeInTheDocument();
    });

    it("shows the same breadcrumb as for guests", async () => {
      await renderPage();
      const breadcrumb = screen.getByRole("navigation", { name: "Brotkrumen" });
      expect(
        within(breadcrumb)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["", "Verhandlungstermin-Finder"]);
      expect(within(breadcrumb).getByRole("link", { name: "Startseite" })).toHaveAttribute(
        "href",
        "https://service.justiz.de/",
      );
    });

    it("keeps the process steps and the pilot notice", async () => {
      await renderPage();
      expect(screen.getByRole("heading", { name: "Der Ablauf" })).toBeInTheDocument();
      expect(
        screen.getByText("Der Onlinedienst befindet sich in der Erprobung (Pilotprojekt)"),
      ).toBeInTheDocument();
    });

    it("does not show the invalid-link alert", async () => {
      await renderPage("/?error=INVALID_TOKEN");
      expect(screen.queryByText("Ihr Anmelde-Link ist abgelaufen.")).not.toBeInTheDocument();
    });
  });
});
