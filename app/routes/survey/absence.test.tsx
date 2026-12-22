import { fireEvent, render, screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { addAbsence, listAbsences, updateAbsence } from "~/adapters/appointments/absences.server";
import { findSurvey, getSavedAnswer, type Survey } from "~/adapters/appointments/survey.server";
import { absenceMessages, MAX_ABSENCES } from "~/core/domain/absence";

import SurveyAbsence, { action, loader } from "./absence";

vi.mock("~/adapters/appointments/absences.server", () => ({
  listAbsences: vi.fn(),
  addAbsence: vi.fn(),
  updateAbsence: vi.fn(),
}));
vi.mock("~/adapters/appointments/survey.server", () => ({
  findSurvey: vi.fn(),
  getSavedAnswer: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const slot = {
  id: "k1",
  slotId: "s1",
  start: Temporal.Instant.from("2099-01-14T09:00:00Z"),
  end: Temporal.Instant.from("2099-01-14T13:00:00Z"),
};

const survey: Survey = {
  appointmentId: "a1",
  aktenzeichen: "574 C 2/99",
  courtCode: null,
  responseDeadline: Temporal.PlainDate.from("2099-01-12"),
  minDurationMinutes: null,
  answered: false,
  slots: [slot],
  proposedSlots: [slot],
};

const base = "http://localhost:3000/anfrage/t1/abwesenheiten";
const list = "/anfrage/t1/abwesenheiten?teilnehmer=p1";
const get = (absenceId: string, search: string) => ({
  request: new Request(`${base}/${absenceId}${search}`),
  params: { token: "t1", absenceId },
});
const post = (absenceId: string, search: string, fields: Record<string, string>) => ({
  request: new Request(`${base}/${absenceId}${search}`, {
    method: "POST",
    body: new URLSearchParams(fields),
  }),
  params: { token: "t1", absenceId },
});

// Split date fields, as without the pilot feature "native-date-time".
const dayFields = (prefix: "start" | "end", day: string, month: string, year: string) => ({
  [`${prefix}Day`]: day,
  [`${prefix}Month`]: month,
  [`${prefix}Year`]: year,
});

const stored = [
  {
    id: "x1",
    start: Temporal.PlainDate.from("2099-02-19"),
    end: Temporal.PlainDate.from("2099-02-19"),
  },
  {
    id: "x2",
    start: Temporal.PlainDate.from("2099-12-22"),
    end: Temporal.PlainDate.from("2100-01-10"),
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
  vi.setSystemTime(new Date("2099-01-01T10:00:00Z"));
  vi.mocked(findSurvey).mockResolvedValue(survey);
  vi.mocked(getSavedAnswer).mockResolvedValue({ name: "Guest C", available: [slot] });
  vi.mocked(listAbsences).mockResolvedValue(stored);
  vi.mocked(addAbsence).mockResolvedValue({
    id: "n",
    start: Temporal.PlainDate.from("2099-03-01"),
    end: Temporal.PlainDate.from("2099-03-01"),
  });
  vi.mocked(updateAbsence).mockResolvedValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("survey absence route", () => {
  it("starts a new single day or range empty", async () => {
    expect(await loader(get("neu", "?teilnehmer=p1&art=tag"))).toMatchObject({
      kind: "tag",
      editing: false,
      values: {
        start: { day: "", month: "", year: "" },
        end: { day: "", month: "", year: "" },
      },
      cancelPath: list,
    });
    expect(await loader(get("neu", "?teilnehmer=p1&art=zeitraum"))).toMatchObject({
      kind: "zeitraum",
    });
  });

  it("changes a stored Abwesenheit in its own form", async () => {
    expect(await loader(get("x1", "?teilnehmer=p1&art=zeitraum"))).toMatchObject({
      kind: "tag",
      editing: true,
      values: { start: { day: "19", month: "02", year: "2099" } },
    });
    expect(await loader(get("x2", "?teilnehmer=p1"))).toMatchObject({
      kind: "zeitraum",
      values: {
        start: { day: "22", month: "12", year: "2099" },
        end: { day: "10", month: "01", year: "2100" },
      },
    });
  });

  it("answers 404 for an Abwesenheit the guest does not have, or a new one of no kind", async () => {
    expect(await callLoader(loader, get("other", "?teilnehmer=p1"))).toMatchObject({
      thrown: true,
      status: 404,
    });
    expect(await callLoader(loader, get("neu", "?teilnehmer=p1&art=woche"))).toMatchObject({
      thrown: true,
      status: 404,
    });
    expect(await callLoader(loader, get("neu", "?teilnehmer=p1"))).toMatchObject({
      thrown: true,
      status: 404,
    });
  });

  it("sends a guest who has not answered to the form", async () => {
    vi.mocked(getSavedAnswer).mockResolvedValue(undefined);

    expect(await callLoader(loader, get("neu", "?teilnehmer=p1&art=tag"))).toMatchObject({
      location: "/anfrage/t1",
    });
    expect(
      await callAction(
        action,
        post("neu", "?teilnehmer=p1&art=tag", dayFields("start", "1", "3", "2099")),
      ),
    ).toMatchObject({ location: "/anfrage/t1" });
    expect(addAbsence).not.toHaveBeenCalled();
  });

  it("adds a single day and goes back to the list", async () => {
    const result = await callAction(
      action,
      post("neu", "?teilnehmer=p1&art=tag", dayFields("start", "1", "3", "2099")),
    );

    expect(addAbsence).toHaveBeenCalledWith({ db: true }, "p1", {
      start: Temporal.PlainDate.from("2099-03-01"),
      end: Temporal.PlainDate.from("2099-03-01"),
    });
    expect(result).toMatchObject({ status: 302, location: list });
  });

  it("adds a range from the native date inputs", async () => {
    await callAction(
      action,
      post("neu", "?teilnehmer=p1&art=zeitraum", {
        "start.format": "native",
        start: "2099-12-22",
        "end.format": "native",
        end: "2100-01-10",
      }),
    );

    expect(addAbsence).toHaveBeenCalledWith({ db: true }, "p1", {
      start: Temporal.PlainDate.from("2099-12-22"),
      end: Temporal.PlainDate.from("2100-01-10"),
    });
  });

  it("changes a stored Abwesenheit", async () => {
    const result = await callAction(
      action,
      post("x2", "?teilnehmer=p1", {
        ...dayFields("start", "20", "12", "2099"),
        ...dayFields("end", "2", "1", "2100"),
      }),
    );

    expect(updateAbsence).toHaveBeenCalledWith({ db: true }, "p1", "x2", {
      start: Temporal.PlainDate.from("2099-12-20"),
      end: Temporal.PlainDate.from("2100-01-02"),
    });
    expect(addAbsence).not.toHaveBeenCalled();
    expect(result).toMatchObject({ location: list });
  });

  it("answers 404 when the Abwesenheit is gone before it is changed", async () => {
    vi.mocked(updateAbsence).mockResolvedValue(false);

    expect(
      await callAction(action, post("x1", "?teilnehmer=p1", dayFields("start", "1", "3", "2099"))),
    ).toMatchObject({ thrown: true, status: 404 });
  });

  it("answers 400 with what was typed and what is wrong, and stores nothing", async () => {
    const result = await callAction(
      action,
      post("neu", "?teilnehmer=p1&art=zeitraum", {
        ...dayFields("start", "10", "1", "2100"),
        ...dayFields("end", "22", "12", "2099"),
      }),
    );

    expect(result).toMatchObject({
      status: 400,
      data: {
        values: { start: { day: "10", month: "1", year: "2100" } },
        errors: { end: absenceMessages.endBeforeStart },
      },
    });
    expect(addAbsence).not.toHaveBeenCalled();
  });

  it("refuses a day in the past", async () => {
    const result = await callAction(
      action,
      post("neu", "?teilnehmer=p1&art=tag", dayFields("start", "31", "12", "2098")),
    );

    expect(result).toMatchObject({
      status: 400,
      data: { errors: { start: absenceMessages.pastDate } },
    });
  });

  it(`refuses a new Abwesenheit beyond ${MAX_ABSENCES}, but still lets the guest change one`, async () => {
    const many = Array.from({ length: MAX_ABSENCES }, (_, index) => ({
      id: `m${index}`,
      start: Temporal.PlainDate.from("2099-02-19"),
      end: Temporal.PlainDate.from("2099-02-19"),
    }));
    vi.mocked(listAbsences).mockResolvedValue(many);

    expect(
      await callAction(
        action,
        post("neu", "?teilnehmer=p1&art=tag", dayFields("start", "1", "3", "2099")),
      ),
    ).toMatchObject({ status: 400, data: { errors: { form: absenceMessages.tooMany } } });
    expect(
      await callAction(action, post("m0", "?teilnehmer=p1", dayFields("start", "1", "3", "2099"))),
    ).toMatchObject({ status: 302 });
  });
});

function renderPage(path: string) {
  const Stub = createRoutesStub([
    {
      path: "/anfrage/:token/abwesenheiten/:absenceId",
      Component: SurveyAbsence,
      loader,
      action,
    },
  ]);
  render(<Stub initialEntries={[path]} />);
}

describe("survey absence page", () => {
  it("asks for one date for a single day", async () => {
    renderPage("/anfrage/t1/abwesenheiten/neu?teilnehmer=p1&art=tag");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Fügen Sie Ihre Abwesenheit hinzu" }),
    ).toBeVisible();
    expect(screen.getByRole("group", { name: "Datum" })).toBeVisible();
    expect(screen.queryByRole("group", { name: "Enddatum" })).toBeNull();
    expect(screen.getByRole("link", { name: "Abbrechen" })).toHaveAttribute("href", list);
    expect(screen.getByRole("button", { name: "Speichern" })).toBeVisible();
  });

  it("asks for a start and an end date for a range, filled in when changing one", async () => {
    renderPage("/anfrage/t1/abwesenheiten/x2?teilnehmer=p1");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ändern Sie Ihre Abwesenheit" }),
    ).toBeVisible();
    expect(screen.getByRole("group", { name: "Startdatum" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Enddatum" })).toBeVisible();
    expect(
      screen.getAllByRole("textbox", { name: "Tag" }).map((input) => input.getAttribute("value")),
    ).toEqual(["22", "10"]);
  });

  it("names every problem of the dates in one message under them", async () => {
    renderPage("/anfrage/t1/abwesenheiten/neu?teilnehmer=p1&art=zeitraum");
    await screen.findByRole("heading", { level: 1 });

    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));

    const message = "Geben Sie ein gültiges Startdatum und Enddatum an";
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByRole("group", { name: "Startdatum" })).toHaveAccessibleDescription(message);
    expect(screen.getByRole("group", { name: "Enddatum" })).toHaveAccessibleDescription(message);
  });

  it("says when the guest has too many Abwesenheiten", async () => {
    vi.mocked(listAbsences).mockResolvedValue(
      Array.from({ length: MAX_ABSENCES }, (_, index) => ({
        id: `m${index}`,
        start: Temporal.PlainDate.from("2099-02-19"),
        end: Temporal.PlainDate.from("2099-02-19"),
      })),
    );
    renderPage("/anfrage/t1/abwesenheiten/neu?teilnehmer=p1&art=tag");
    await screen.findByRole("heading", { level: 1 });

    fireEvent.change(screen.getByRole("textbox", { name: "Tag" }), { target: { value: "1" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Monat" }), { target: { value: "3" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Jahr" }), { target: { value: "2099" } });
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));

    expect(await screen.findByText(absenceMessages.tooMany)).toBeVisible();
  });
});
