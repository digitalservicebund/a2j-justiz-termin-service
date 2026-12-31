import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import {
  deleteAbsence,
  getAppointmentJudgeId,
  listAbsences,
} from "~/adapters/appointments/absences.server";
import { findSurvey, getSavedAnswer, type Survey } from "~/adapters/appointments/survey.server";
import { getHearingSchedule } from "~/adapters/users/sitzungstage.server";
import type { HearingHours, Sitzungstag, Weekday } from "~/core/domain/sitzungstag";

import SurveyAbsences, { action, loader } from "./absences";

vi.mock("~/adapters/appointments/absences.server", () => ({
  listAbsences: vi.fn(),
  deleteAbsence: vi.fn(),
  getAppointmentJudgeId: vi.fn(),
}));
vi.mock("~/adapters/appointments/survey.server", () => ({
  findSurvey: vi.fn(),
  getSavedAnswer: vi.fn(),
}));
vi.mock("~/adapters/users/sitzungstage.server", () => ({ getHearingSchedule: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const params = { token: "t1" };
const url = "http://localhost:3000/anfrage/t1/abwesenheiten";
const at = (hour: number, minute = 0) => new Temporal.PlainTime(hour, minute);
const sitzungstag = (id: string, weekday: Weekday, hours: HearingHours | null): Sitzungstag => ({
  id,
  weekday,
  hours,
});

const slot = {
  id: "k1",
  slotId: "s1",
  start: Temporal.Instant.from("2099-01-14T09:00:00Z"),
  end: Temporal.Instant.from("2099-01-14T13:00:00Z"),
};

// Behind the universal link: the guest is known by the participant the answer created.
const survey: Survey = {
  appointmentId: "a1",
  aktenzeichen: "574 C 2/99",
  courtCode: null,
  responseDeadline: Temporal.PlainDate.from("2099-01-12"),
  minDurationMinutes: null,
  answered: false,
  universalLinkFull: false,
  slots: [slot],
  proposedSlots: [slot],
};

const get = (search = "?teilnehmer=p1") => new Request(`${url}${search}`);
const post = (fields: Record<string, string>, search = "?teilnehmer=p1") =>
  new Request(`${url}${search}`, { method: "POST", body: new URLSearchParams(fields) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(findSurvey).mockResolvedValue(survey);
  vi.mocked(getSavedAnswer).mockResolvedValue({ name: "Guest C", available: [slot] });
  vi.mocked(listAbsences).mockResolvedValue([]);
  vi.mocked(getAppointmentJudgeId).mockResolvedValue("j1");
  vi.mocked(getHearingSchedule).mockResolvedValue({ hours: null, sitzungstage: [] });
});

describe("survey absences route", () => {
  it("answers 404 for an unknown or closed survey", async () => {
    vi.mocked(findSurvey).mockResolvedValue(undefined);

    expect(await callLoader(loader, { request: get(), params })).toMatchObject({
      thrown: true,
      status: 404,
    });
    expect(listAbsences).not.toHaveBeenCalled();
  });

  it("sends a guest who has not answered, or a stranger, to the form", async () => {
    expect(await callLoader(loader, { request: get(""), params })).toMatchObject({
      location: "/anfrage/t1",
    });

    vi.mocked(getSavedAnswer).mockResolvedValue(undefined);
    expect(await callLoader(loader, { request: get("?teilnehmer=other"), params })).toMatchObject({
      location: "/anfrage/t1",
    });
    expect(
      await callAction(action, { request: post({ intent: "delete:x1" }), params }),
    ).toMatchObject({ location: "/anfrage/t1" });
    expect(listAbsences).not.toHaveBeenCalled();
    expect(deleteAbsence).not.toHaveBeenCalled();
  });

  it("acts for the guest of a personal link only, whatever the address says", async () => {
    vi.mocked(findSurvey).mockResolvedValue({
      ...survey,
      answered: true,
      participant: { id: "own", name: "Person A" },
    });

    const result = await loader({ request: get("?teilnehmer=someone-else"), params });

    expect(getSavedAnswer).toHaveBeenCalledWith({ db: true }, "a1", "own");
    expect(listAbsences).toHaveBeenCalledWith({ db: true }, "own");
    expect(result.nextPath).toBe("/anfrage/t1/naechste-schritte?teilnehmer=own");
  });

  it("goes straight to the next steps when no window is left to agree on", async () => {
    vi.mocked(findSurvey).mockResolvedValue({ ...survey, slots: [] });

    expect(await callLoader(loader, { request: get(), params })).toMatchObject({
      location: "/anfrage/t1/naechste-schritte?teilnehmer=p1",
    });
  });

  it("lists the guest's Abwesenheiten with the pages to add, change and go on", async () => {
    vi.mocked(listAbsences).mockResolvedValue([
      {
        id: "x1",
        start: Temporal.PlainDate.from("2099-12-22"),
        end: Temporal.PlainDate.from("2100-01-10"),
      },
      {
        id: "x2",
        start: Temporal.PlainDate.from("2100-02-19"),
        end: Temporal.PlainDate.from("2100-02-19"),
      },
    ]);

    const result = await loader({ request: get(), params });

    expect(result).toMatchObject({
      aktenzeichen: "574 C 2/99",
      court: null,
      responseDeadline: "2099-01-12",
      absences: [
        {
          id: "x1",
          label: "22. Dezember 2099 bis 10. Januar 2100",
          editPath: "/anfrage/t1/abwesenheiten/x1?teilnehmer=p1",
        },
        {
          id: "x2",
          label: "19. Februar 2100",
          editPath: "/anfrage/t1/abwesenheiten/x2?teilnehmer=p1",
        },
      ],
      addDayPath: "/anfrage/t1/abwesenheiten/neu?teilnehmer=p1&art=tag",
      addRangePath: "/anfrage/t1/abwesenheiten/neu?teilnehmer=p1&art=zeitraum",
      nextPath: "/anfrage/t1/naechste-schritte?teilnehmer=p1",
    });
    expect(listAbsences).toHaveBeenCalledWith({ db: true }, "p1");
  });

  it("names the judge's Sitzungstage with the hours that count on them", async () => {
    vi.mocked(getHearingSchedule).mockResolvedValue({
      hours: { start: at(8, 30), end: at(16, 30) },
      sitzungstage: [
        sitzungstag("d", 4, { start: at(9, 30), end: at(17) }),
        sitzungstag("b", 2, null),
      ],
    });

    const result = await loader({ request: get(), params });

    expect(getHearingSchedule).toHaveBeenCalledWith({ db: true }, "j1");
    expect(result.sitzungstage).toEqual([
      "Dienstags von 08:30 bis 16:30",
      "Donnerstags von 09:30 bis 17:00",
    ]);
  });

  it("names just the weekday without hours, and nothing without Sitzungstage", async () => {
    vi.mocked(getHearingSchedule).mockResolvedValue({
      hours: null,
      sitzungstage: [sitzungstag("m", 1, null)],
    });
    expect((await loader({ request: get(), params })).sitzungstage).toEqual(["Montags"]);

    vi.mocked(getHearingSchedule).mockResolvedValue({
      hours: { start: at(8), end: at(12) },
      sitzungstage: [],
    });
    expect((await loader({ request: get(), params })).sitzungstage).toEqual([]);

    vi.mocked(getAppointmentJudgeId).mockResolvedValue(undefined);
    expect((await loader({ request: get(), params })).sitzungstage).toEqual([]);
  });

  it("deletes one of the guest's Abwesenheiten and shows the list again", async () => {
    vi.mocked(deleteAbsence).mockResolvedValue(true);

    const result = await callAction(action, { request: post({ intent: "delete:x1" }), params });

    expect(deleteAbsence).toHaveBeenCalledWith({ db: true }, "p1", "x1");
    expect(result).toMatchObject({
      status: 302,
      location: "/anfrage/t1/abwesenheiten?teilnehmer=p1",
    });
  });

  it("answers 404 for an Abwesenheit the guest does not have", async () => {
    vi.mocked(deleteAbsence).mockResolvedValue(false);

    expect(
      await callAction(action, { request: post({ intent: "delete:x9" }), params }),
    ).toMatchObject({ thrown: true, status: 404 });
  });

  it("answers 400 for any other intent", async () => {
    for (const intent of ["delete:", "save", ""]) {
      expect(await callAction(action, { request: post({ intent }), params })).toMatchObject({
        thrown: true,
        status: 400,
      });
    }
    expect(deleteAbsence).not.toHaveBeenCalled();
  });
});

function renderPage() {
  const Stub = createRoutesStub([
    { path: "/anfrage/:token/abwesenheiten", Component: SurveyAbsences, loader },
  ]);
  render(<Stub initialEntries={["/anfrage/t1/abwesenheiten?teilnehmer=p1"]} />);
}

describe("survey absences page", () => {
  it("asks for Abwesenheiten and says when there are none yet", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Optional: Teilen Sie Abwesenheiten mit dem Gericht. Das erhöht die Wahrscheinlichkeit, einen passenden Termin zu finden.",
      }),
    ).toBeVisible();
    expect(screen.getByText("Sie haben keine Abwesenheiten hinzugefügt.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Tag hinzufügen" })).toHaveAttribute(
      "href",
      "/anfrage/t1/abwesenheiten/neu?teilnehmer=p1&art=tag",
    );
    expect(screen.getByRole("link", { name: "Zeitraum hinzufügen" })).toHaveAttribute(
      "href",
      "/anfrage/t1/abwesenheiten/neu?teilnehmer=p1&art=zeitraum",
    );
    expect(screen.getByRole("link", { name: "Weiter" })).toHaveAttribute(
      "href",
      "/anfrage/t1/naechste-schritte?teilnehmer=p1",
    );
  });

  it("shows the judge's Sitzungstage in a box", async () => {
    vi.mocked(getHearingSchedule).mockResolvedValue({
      hours: { start: at(8, 30), end: at(16, 30) },
      sitzungstage: [sitzungstag("b", 2, null)],
    });
    renderPage();

    const box = (
      await screen.findByRole("heading", {
        name: "Verhandlungszeiten des Richters bzw. der Richterin",
      })
    ).closest("section")!;
    expect(within(box).getByRole("listitem")).toHaveTextContent("Dienstags von 08:30 bis 16:30");
  });

  it("leaves the box out when the judge has no Sitzungstage", async () => {
    renderPage();

    await screen.findByRole("heading", { level: 1 });
    expect(
      screen.queryByRole("heading", { name: "Verhandlungszeiten des Richters bzw. der Richterin" }),
    ).toBeNull();
  });

  it("lists every Abwesenheit with buttons to change and delete it", async () => {
    vi.mocked(listAbsences).mockResolvedValue([
      {
        id: "x1",
        start: Temporal.PlainDate.from("2100-02-01"),
        end: Temporal.PlainDate.from("2100-02-07"),
      },
    ]);
    renderPage();

    const table = await screen.findByRole("table", { name: "Abwesenheiten" });
    expect(within(table).getByRole("cell", { name: "1. bis 7. Februar 2100" })).toBeVisible();
    expect(
      within(table).getByRole("link", { name: "Abwesenheit 1. bis 7. Februar 2100 bearbeiten" }),
    ).toHaveAttribute("href", "/anfrage/t1/abwesenheiten/x1?teilnehmer=p1");
    const remove = within(table).getByRole("button", {
      name: "Abwesenheit 1. bis 7. Februar 2100 löschen",
    });
    expect(remove).toHaveAttribute("value", "delete:x1");
    expect(remove).toHaveAttribute("form", "abwesenheit-loeschen");
    expect(screen.queryByText("Sie haben keine Abwesenheiten hinzugefügt.")).toBeNull();
  });
});
