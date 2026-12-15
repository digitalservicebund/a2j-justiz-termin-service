import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import { listAppointmentAbsences } from "~/adapters/appointments/absences.server";
import { getAppointment } from "~/adapters/appointments/appointments.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import { listGuests } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { toAnsweredSlot, type SlotResponse } from "~/core/domain/availability";
import type { AuthUser } from "~/core/domain/user";

import SlotAnswers, { loader } from "./slot-answers";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/absences.server", () => ({ listAppointmentAbsences: vi.fn() }));
vi.mock("~/adapters/appointments/availability.server", () => ({ readAvailability: vi.fn() }));
vi.mock("~/adapters/appointments/invitations.server", () => ({ listGuests: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const params = { appointmentId: "a1", slotId: "s1" };
const url = "http://localhost:3000/overview/a1/zeitfenster/s1/rueckmeldungen";

// 10:00 to 14:00 Berlin time on Thursday 14 January 2027 is 09:00 to 13:00 UTC.
const slot = {
  id: "s1",
  start: Temporal.Instant.from("2027-01-14T09:00:00Z"),
  end: Temporal.Instant.from("2027-01-14T13:00:00Z"),
};

// "Termin auswählen" opens the Startzeit of the whole Zeitfenster, on any weekday.
const START_TIME_PATH = `/overview/a1/select/startzeit?fenster=s1_${slot.start.epochMilliseconds}_${slot.end.epochMilliseconds}&wochentag=alle`;

const open = {
  id: "a1",
  status: "open" as const,
  universalToken: "tok1",
  aktenzeichen: "574 C 65412/26",
  slots: [slot],
};

const answer = (participantId: string, name: string, available: boolean): SlotResponse => ({
  participantId,
  name,
  available,
  windows: available ? [{ start: slot.start, end: slot.end }] : [],
});

function answering(...responses: SlotResponse[]) {
  vi.mocked(readAvailability).mockResolvedValue({
    minDurationMinutes: null,
    slots: [toAnsweredSlot(slot, responses)],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(judge);
  vi.mocked(getAppointment).mockResolvedValue(open);
  vi.mocked(listAppointmentAbsences).mockResolvedValue([]);
  vi.mocked(listGuests).mockResolvedValue([
    { id: "p1", email: "person.a@example.com", safeId: null, name: "Person A", invitations: [] },
    { id: "p2", email: "guest.b@example.com", safeId: null, name: null, invitations: [] },
  ]);
  answering(answer("p1", "Person A", true), answer("u1", "Person D", true));
});

describe("Zeitfenster page loader", () => {
  it("answers 403 to a user who is no judge, such as a party", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(forbidden);

    await expect(loader({ request: new Request(url), params })).rejects.toBe(forbidden);
    expect(requireRole).toHaveBeenCalledWith(expect.any(Request), "richter");
    expect(readAvailability).not.toHaveBeenCalled();
  });

  it("answers 404 for the appointment of another judge or to an administrator", async () => {
    vi.mocked(getAppointment).mockResolvedValue(undefined);

    const result = await callLoader(loader, { request: new Request(url), params });

    expect(result).toMatchObject({ thrown: true, status: 404 });
    expect(readAvailability).not.toHaveBeenCalled();
  });

  it("answers 404 for a Zeitfenster of another appointment", async () => {
    const result = await callLoader(loader, {
      request: new Request(url),
      params: { ...params, slotId: "s9" },
    });

    expect(result).toMatchObject({ thrown: true, status: 404 });
  });

  it("returns everyone's answer and the Startzeit of this Zeitfenster", async () => {
    const result = await loader({ request: new Request(url), params });

    expect(result).toMatchObject({
      title: "Donnerstag, 14. Januar 2027 von 10:00 bis 14:00",
      select: START_TIME_PATH,
    });
    expect(result.people.map(({ id, status }) => [id, status])).toEqual([
      ["p1", "Verfügbar"],
      ["p2", "Keine Rückmeldung"],
      ["u1", "Verfügbar"],
    ]);
  });

  it("offers no choice of a Zeitfenster that someone cannot make", async () => {
    answering(answer("p1", "Person A", false));

    expect(await loader({ request: new Request(url), params })).toMatchObject({
      select: "ruledOut",
    });
  });

  it("offers no choice once the survey is closed", async () => {
    vi.mocked(getAppointment).mockResolvedValue({ ...open, status: "confirmed" });

    expect(await loader({ request: new Request(url), params })).toMatchObject({
      select: "closed",
    });
  });
});

function renderPage() {
  const Stub = createRoutesStub([
    {
      path: "/overview/:appointmentId/zeitfenster/:slotId/rueckmeldungen",
      Component: SlotAnswers,
      loader,
    },
  ]);
  render(<Stub initialEntries={["/overview/a1/zeitfenster/s1/rueckmeldungen"]} />);
}

describe("SlotAnswers", () => {
  it("shows the Zeitfenster, one table of answers and the choice of the Termin", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Donnerstag, 14. Januar 2027 von 10:00 bis 14:00",
      }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Zur Terminanfrage" })).toHaveAttribute(
      "href",
      "/overview/a1",
    );
    expect(screen.getByRole("link", { name: "Termin auswählen" })).toHaveAttribute(
      "href",
      START_TIME_PATH,
    );
    const tables = screen.getAllByRole("table");
    expect(tables).toHaveLength(1);
    expect(
      within(tables[0]!)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["SAFE-ID / E-Mail-Adresse", "Name", "Status"]);
    expect(
      within(tables[0]!)
        .getAllByRole("row")
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole("cell")
            .map((cell) => cell.textContent),
        ),
    ).toEqual([
      ["person.a@example.com", "Person A", "Verfügbar"],
      ["guest.b@example.com", "", "Keine Rückmeldung"],
      ["Allgemeiner Link", "Person D", "Verfügbar"],
    ]);
    const crumbs = screen.getByRole("navigation", { name: "Brotkrumen" });
    expect(within(crumbs).getByText("Zeitfenster")).toHaveAttribute("aria-current", "page");
  });

  it("says why a Zeitfenster someone cannot make cannot be chosen", async () => {
    answering(answer("p1", "Person A", false));
    renderPage();

    expect(
      await screen.findByText("In diesem Zeitfenster haben nicht alle Verfahrensbeteiligten Zeit."),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: "Termin auswählen" })).toBeNull();
  });
});
