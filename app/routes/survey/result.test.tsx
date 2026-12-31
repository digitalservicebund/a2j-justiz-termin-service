import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import {
  findSurvey,
  getSavedAnswer,
  type SavedAnswer,
  type Survey,
} from "~/adapters/appointments/survey.server";
import { getSessionUser } from "~/adapters/session/session";
import type { AuthUser } from "~/core/domain/user";

import SurveyResult, { loader } from "./result";

vi.mock("~/adapters/appointments/survey.server", () => ({
  findSurvey: vi.fn(),
  getSavedAnswer: vi.fn(),
}));
vi.mock("~/adapters/session/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const signedInUser: AuthUser = {
  id: "u1",
  name: "Judge B",
  email: "judge.b@example.com",
  roles: ["richter"],
};

const params = { token: "t1" };
const url = "http://localhost:3000/anfrage/t1/naechste-schritte";

const survey: Survey = {
  appointmentId: "a1",
  aktenzeichen: "574 C 65412/26",
  courtCode: "B2402",
  // A Monday.
  responseDeadline: Temporal.PlainDate.from("2026-11-30"),
  minDurationMinutes: null,
  answered: false,
  universalLinkFull: false,
  slots: [],
  proposedSlots: [
    {
      id: "s1",
      start: Temporal.Instant.from("2026-09-17T08:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T12:00:00Z"),
    },
    {
      id: "s2",
      start: Temporal.Instant.from("2026-09-21T07:00:00Z"),
      end: Temporal.Instant.from("2026-09-21T09:00:00Z"),
    },
  ],
};

// 10:00 and 14:00 Berlin time in September are 08:00 and 12:00 UTC.
const available: SavedAnswer = {
  name: "Guest C",
  available: [
    {
      id: "k1",
      slotId: "s1",
      start: Temporal.Instant.from("2026-09-17T08:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T12:00:00Z"),
    },
    {
      id: "k3",
      slotId: "s3",
      start: Temporal.Instant.from("2026-09-24T12:00:00Z"),
      end: Temporal.Instant.from("2026-09-24T15:00:00Z"),
    },
  ],
};

describe("survey result route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findSurvey).mockResolvedValue(survey);
    vi.mocked(getSavedAnswer).mockResolvedValue(available);
    vi.mocked(getSessionUser).mockResolvedValue(null);
  });

  it("answers 404 for an unknown or closed survey", async () => {
    vi.mocked(findSurvey).mockResolvedValue(undefined);

    await expect(
      loader({ request: new Request(`${url}?teilnehmer=p1`), params }),
    ).rejects.toMatchObject({ init: { status: 404 } });
    expect(getSavedAnswer).not.toHaveBeenCalled();
  });

  it("lists the windows the participant said yes to, one row each", async () => {
    const result = await loader({ request: new Request(`${url}?teilnehmer=p1`), params });

    expect(getSavedAnswer).toHaveBeenCalledWith({ db: true }, "a1", "p1");
    expect(result.windows.map(({ date, time }) => [date, time])).toEqual([
      ["Donnerstag, 17. September 2026", "10:00 bis 14:00"],
      ["Donnerstag, 24. September 2026", "14:00 bis 17:00"],
    ]);
    expect(result.calendarPath).toBe("/anfrage/t1/terminblocker.ics?teilnehmer=p1");
  });

  it("lists the proposed windows only when the participant has no window left", async () => {
    const withAnswer = await loader({ request: new Request(`${url}?teilnehmer=p1`), params });
    expect(withAnswer.proposedWindows).toEqual([]);

    vi.mocked(getSavedAnswer).mockResolvedValue({ name: "Guest C", available: [] });
    const none = await loader({ request: new Request(`${url}?teilnehmer=p1`), params });
    expect(none).toMatchObject({ aktenzeichen: "574 C 65412/26" });
    expect(none.proposedWindows.map(({ date }) => date)).toEqual([
      "Donnerstag, 17. September 2026",
      "Montag, 21. September 2026",
    ]);
  });

  it("sends visitors without a participant to the form", async () => {
    const thrown = await callLoader(loader, { request: new Request(url), params });

    expect(thrown).toMatchObject({ thrown: true, location: "/anfrage/t1" });
    expect(getSavedAnswer).not.toHaveBeenCalled();
  });

  it("sends visitors with an unknown participant or one that has not answered to the form", async () => {
    vi.mocked(getSavedAnswer).mockResolvedValue(undefined);

    const thrown = await callLoader(loader, {
      request: new Request(`${url}?teilnehmer=other`),
      params,
    });

    expect(thrown).toMatchObject({ thrown: true, status: 302, location: "/anfrage/t1" });
  });
});

function renderResult() {
  const Stub = createRoutesStub([
    { path: "/anfrage/:token/naechste-schritte", Component: SurveyResult, loader },
  ]);
  render(<Stub initialEntries={["/anfrage/t1/naechste-schritte?teilnehmer=p1"]} />);
}

describe("survey result page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findSurvey).mockResolvedValue(survey);
    vi.mocked(getSavedAnswer).mockResolvedValue(available);
    vi.mocked(getSessionUser).mockResolvedValue(null);
  });

  it("thanks the guest and lists the next steps with the available windows", async () => {
    renderResult();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Danke für das Angeben Ihrer Verfügbarkeiten.",
      }),
    ).toBeVisible();
    // No buttons in the banner: guests have no overview to go to.
    expect(screen.queryByRole("link", { name: "Nächste Schritte" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Zu den Terminanfragen" })).toBeNull();

    const list = screen
      .getByRole("heading", { level: 2, name: "Nächste Schritte" })
      .closest("section")!;
    const steps = within(list)
      .getAllByRole("listitem")
      .filter((item) => item.parentElement?.tagName === "OL");
    expect(
      steps.map((step) => within(step).getByRole("heading", { level: 3 }).textContent),
    ).toEqual([
      "Halten Sie sich die angegebenen Zeitfenster frei.",
      "Weitere Verfahrensbeteiligte geben ihre Verfügbarkeiten an.",
      "Das Gericht wählt einen passenden Termin aus.",
      "Sie erhalten die Ladung.",
    ]);
    const table = within(steps[0]!).getByRole("table", { name: "Zeitfenster" });
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      "Donnerstag, 17. September 202610:00 bis 14:00",
      "Donnerstag, 24. September 202614:00 bis 17:00",
    ]);
  });

  it("names the Rückmeldedatum under the step that waits for the other guests", async () => {
    renderResult();

    await screen.findByRole("heading", { level: 1 });
    const step = screen
      .getByRole("heading", {
        level: 3,
        name: "Weitere Verfahrensbeteiligte geben ihre Verfügbarkeiten an.",
      })
      .closest("li")!;
    expect(within(step).getByText("Rückmeldung spätestens am")).toBeVisible();
    expect(within(step).getByText("Montag, 30. November 2026, 23:59 Uhr")).toBeVisible();
  });

  it("names no Rückmeldedatum for a Terminanfrage that has none", async () => {
    vi.mocked(findSurvey).mockResolvedValue({ ...survey, responseDeadline: null });
    renderResult();

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText("Rückmeldung spätestens am")).toBeNull();
  });

  it("offers the guest a calendar file of their windows in the first step, without a subscription", async () => {
    renderResult();

    await screen.findByRole("heading", { level: 1 });
    const teaser = screen
      .getByRole("heading", { level: 4, name: "Terminblocker im Kalender speichern - Optional" })
      .closest("section")!;
    expect(teaser.closest("li")).toHaveTextContent(
      "Halten Sie sich die angegebenen Zeitfenster frei",
    );
    expect(
      within(teaser).getByText(
        "Wenn Sie die Datei öffnen, speichern Sie die Zeitfenster und Termine einmalig in Ihrem Kalender. Änderungen werden nicht automatisch aktualisiert.",
      ),
    ).toBeVisible();
    expect(within(teaser).getByRole("link", { name: "Termindatei herunterladen" })).toHaveAttribute(
      "href",
      "/anfrage/t1/terminblocker.ics?teilnehmer=p1",
    );
    expect(within(teaser).queryByRole("link", { name: "Kalender abonnieren" })).toBeNull();
  });

  it("shows no sidebar and links the breadcrumb to the public start page without a user", async () => {
    renderResult();

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("navigation", { name: "Bereiche" })).toBeNull();
    expect(screen.queryByText("Angemeldet als:")).toBeNull();
    const breadcrumb = screen.getByRole("navigation", { name: "Brotkrumen" });
    expect(
      within(breadcrumb).getByRole("link", { name: "Verhandlungstermin-Finder" }),
    ).toHaveAttribute("href", "/verhandlungstermin-finder/");
  });

  it("shows the sidebar next to the content for a signed-in user", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(signedInUser);
    renderResult();

    const nav = await screen.findByRole("navigation", { name: "Bereiche" });
    expect(
      within(nav)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Übersicht", "Kalender", "Kalender abonnieren", "Einstellungen"]);
    expect(within(nav).getByRole("link", { name: "Übersicht" })).toHaveAttribute(
      "href",
      "/overview",
    );
    expect(screen.getByText("judge.b@example.com")).toBeVisible();
    const breadcrumb = screen.getByRole("navigation", { name: "Brotkrumen" });
    expect(
      within(breadcrumb).getByRole("link", { name: "Verhandlungstermin-Finder" }),
    ).toHaveAttribute("href", "/");
  });

  it("does not ask for a login: the loader answers without a user", async () => {
    const result = await loader({ request: new Request(`${url}?teilnehmer=p1`), params });

    expect(result.user).toBeNull();
  });

  it("tells the guest that no option works when no window fits", async () => {
    vi.mocked(getSavedAnswer).mockResolvedValue({ name: "Guest C", available: [] });
    renderResult();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben.",
      }),
    ).toBeVisible();
    expect(screen.getByText("574 C 65412/26")).toBeVisible();
    expect(screen.getByText("10:00 bis 14:00")).toBeVisible();
    expect(screen.getByText("09:00 bis 11:00")).toBeVisible();
    expect(screen.getByText("Rückmeldung spätestens am")).toBeVisible();
    expect(screen.getByText("Montag, 30. November 2026, 23:59 Uhr")).toBeVisible();
    expect(
      screen.getByText("Das Gericht wird wahrscheinlich eine neue Terminanfrage erstellen."),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Nächste Schritte" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Bereiche" })).toBeNull();
  });
});
