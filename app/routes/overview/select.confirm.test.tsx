import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { confirmAppointment, getAppointment } from "~/adapters/appointments/appointments.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import { listGuests, type Guest } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { getHearingSchedule } from "~/adapters/users/sitzungstage.server";
import { toAnsweredSlot } from "~/core/domain/availability";
import { windowKey } from "~/core/domain/availability";
import type { AuthUser } from "~/core/domain/user";
import { sendTerminSelectedEmail } from "~/lib/email/send-termin-selected-email";
import { log } from "~/lib/infra/logging";

import OverviewSelectConfirm, { action, loader } from "./select.confirm";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({
  getAppointment: vi.fn(),
  confirmAppointment: vi.fn(),
}));
vi.mock("~/adapters/appointments/availability.server", () => ({ readAvailability: vi.fn() }));
vi.mock("~/adapters/appointments/invitations.server", () => ({ listGuests: vi.fn() }));
vi.mock("~/adapters/users/sitzungstage.server", () => ({ getHearingSchedule: vi.fn() }));
vi.mock("~/lib/email/send-termin-selected-email", () => ({ sendTerminSelectedEmail: vi.fn() }));
vi.mock("~/lib/infra/logging", async () => (await import("~tests/logging")).loggingMock());
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const params = { appointmentId: "a1" };
const url = "http://localhost:3000/overview/a1/select/confirm";

// 15:30 to 18:00 Berlin time in November is 14:30 to 17:00 UTC; Monday 9 November 2026.
const open = {
  id: "a1",
  status: "open" as const,
  aktenzeichen: "574 C 65412/26",
  courtCode: "B2402",
  // A Monday.
  responseDeadline: Temporal.PlainDate.from("2026-11-02") as Temporal.PlainDate | null,
  slots: [
    {
      id: "s1",
      start: Temporal.Instant.from("2026-11-09T14:30:00Z"),
      end: Temporal.Instant.from("2026-11-09T17:00:00Z"),
    },
  ],
};

// Nobody has answered yet, so every slot is left whole.
const availability = {
  minDurationMinutes: null,
  slots: open.slots.map((slot) => toAnsweredSlot(slot, [])),
};
const [K0] = open.slots.map(({ id, start, end }) => windowKey({ slotId: id, start, end }));
const query = `?fenster=${K0}&stunde=16&minute=30`;

function postRequest(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return new Request(url, { method: "POST", body: form });
}

const choice = { fenster: K0, stunde: "16", minute: "30" };

const at = Temporal.Instant.from("2026-11-01T09:00:00Z");
const sent = (channel: "email" | "erv" | "manual") => ({ channel, at, status: "sent" as const });

// Who the judge listed and how each was invited.
const guests: Guest[] = [
  {
    id: "p1",
    email: "person.a@example.com",
    safeId: null,
    name: "Person A",
    invitations: [sent("email")],
  },
  // Listed with an address, but invited through the ERV only.
  {
    id: "p2",
    email: "person.b@example.com",
    safeId: "DE.Example.1",
    name: "Person B",
    invitations: [sent("erv")],
  },
  { id: "p3", email: null, safeId: "DE.Example.2", name: "Person C", invitations: [sent("erv")] },
  // Invited outside the app and recorded as such.
  {
    id: "p4",
    email: "guest.d@example.com",
    safeId: null,
    name: null,
    invitations: [sent("manual")],
  },
  // Never invited.
  { id: "p5", email: "guest.e@example.com", safeId: null, name: null, invitations: [] },
  {
    id: "p6",
    email: "guest.f@example.com",
    safeId: null,
    name: null,
    invitations: [sent("email")],
  },
];

describe("overview select confirm route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(getAppointment).mockResolvedValue(open);
    vi.mocked(readAvailability).mockResolvedValue(availability);
    vi.mocked(confirmAppointment).mockResolvedValue(true);
    vi.mocked(listGuests).mockResolvedValue(guests);
    vi.mocked(getHearingSchedule).mockResolvedValue({ hours: null, sitzungstage: [] });
    vi.mocked(sendTerminSelectedEmail).mockResolvedValue(true);
  });

  it("requires the richter role to load and to submit", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(forbidden);

    await expect(loader({ request: new Request(url + query), params })).rejects.toBe(forbidden);
    await expect(
      action({ request: postRequest({ intent: "confirm", ...choice }), params }),
    ).rejects.toBe(forbidden);
    expect(getAppointment).not.toHaveBeenCalled();
    expect(confirmAppointment).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown appointment or one of another user", async () => {
    vi.mocked(getAppointment).mockResolvedValue(undefined);

    await expect(loader({ request: new Request(url + query), params })).rejects.toMatchObject({
      init: { status: 404 },
    });
    await expect(
      action({ request: postRequest({ intent: "confirm", ...choice }), params }),
    ).rejects.toMatchObject({ init: { status: 404 } });
    expect(confirmAppointment).not.toHaveBeenCalled();
  });

  it("names the chosen start for review", async () => {
    const result = await loader({ request: new Request(url + query), params });

    expect(result).toMatchObject({
      aktenzeichen: "574 C 65412/26",
      values: { slot: K0, hour: "16", minute: "30" },
      termin: expect.stringMatching(/^\p{L}+, 9\. November 2026 um 16:30$/u),
    });
  });

  it("returns the Rückmeldedatum for review, or none for an older Terminanfrage", async () => {
    expect(await loader({ request: new Request(url + query), params })).toMatchObject({
      responseDeadline: "2026-11-02",
    });

    vi.mocked(getAppointment).mockResolvedValue({ ...open, responseDeadline: null });
    expect(await loader({ request: new Request(url + query), params })).toMatchObject({
      responseDeadline: null,
    });
  });

  it("sends an appointment that is not open to its detail page", async () => {
    vi.mocked(getAppointment).mockResolvedValue({ ...open, status: "confirmed" });

    const thrown = await callLoader(loader, { request: new Request(url + query), params });

    expect(thrown).toMatchObject({ thrown: true, location: "/overview/a1" });
  });

  it("sends the judge back to the Startzeit when the query is out of bounds", async () => {
    for (const search of [`fenster=${K0}&stunde=18&minute=0`, "fenster=3&stunde=16&minute=0"]) {
      const thrown = await callLoader(loader, { request: new Request(`${url}?${search}`), params });
      expect(thrown).toMatchObject({
        thrown: true,
        location: `/overview/a1/select/startzeit?${search}`,
      });
    }
  });

  it("sends the judge to the windows without a window, with the filters", async () => {
    for (const [search, location] of [
      ["", "/overview/a1/select"],
      ["?zeit=vormittags", "/overview/a1/select?zeit=vormittags"],
    ]) {
      const thrown = await callLoader(loader, { request: new Request(url + search), params });
      expect(thrown).toMatchObject({ thrown: true, location });
    }
  });

  it("carries the filters through the review", async () => {
    const result = await loader({ request: new Request(`${url}${query}&pflicht=`), params });

    expect(result).toMatchObject({
      hidden: `fenster=${K0}&stunde=16&minute=30&pflicht=`,
      overviewSearch: "pflicht=",
    });
  });

  it("goes back to the choice and keeps it", async () => {
    const response = await callAction(action, {
      request: postRequest({ intent: "back", ...choice }),
      params,
    });

    expect(response.location).toBe(
      `/overview/a1/select/startzeit?fenster=${K0}&stunde=16&minute=30`,
    );
    expect(confirmAppointment).not.toHaveBeenCalled();
  });

  it("confirms the window from the chosen start to the end of the slot", async () => {
    const response = await callAction(action, {
      request: postRequest({ intent: "confirm", ...choice }),
      params,
    });

    expect(confirmAppointment).toHaveBeenCalledWith(
      { db: true },
      "1",
      "a1",
      {
        start: Temporal.Instant.from("2026-11-09T15:30:00Z"),
        end: Temporal.Instant.from("2026-11-09T17:00:00Z"),
      },
      "all",
    );
    expect(response.location).toBe("/overview/a1/selected");
  });

  it("confirms in what the ticked people leave, and requires only them", async () => {
    // Person A can make 15:30 to 16:30 only; Person B can make the whole slot.
    const slot = open.slots[0]!;
    const partOf = { start: slot.start, end: Temporal.Instant.from("2026-11-09T15:30:00Z") };
    vi.mocked(readAvailability).mockResolvedValue({
      minDurationMinutes: null,
      slots: [
        toAnsweredSlot(slot, [
          { participantId: "p1", name: "Person A", available: true, windows: [partOf] },
          { participantId: "p2", name: "Person B", available: true, windows: [slot] },
        ]),
      ],
    });

    // Everyone required: the whole slot is gone, so the judge picks again.
    const everyone = await callAction(action, {
      request: postRequest({ intent: "confirm", ...choice }),
      params,
    });
    expect(everyone.location).toBe(
      `/overview/a1/select/startzeit?fenster=${K0}&stunde=16&minute=30`,
    );
    expect(confirmAppointment).not.toHaveBeenCalled();

    // Only Person B ticked: the whole slot is left.
    const form = new FormData();
    for (const [key, value] of Object.entries({ intent: "confirm", ...choice }))
      form.set(key, value);
    form.append("pflicht", "p2");
    const ticked = await callAction(action, {
      request: new Request(url, { method: "POST", body: form }),
      params,
    });
    expect(ticked.location).toBe("/overview/a1/selected");
    expect(confirmAppointment).toHaveBeenCalledWith(
      { db: true },
      "1",
      "a1",
      {
        start: Temporal.Instant.from("2026-11-09T15:30:00Z"),
        end: Temporal.Instant.from("2026-11-09T17:00:00Z"),
      },
      new Set(["p2"]),
    );
  });

  it("mails the chosen Termin to every guest the app invited by e-mail, and to no one else", async () => {
    await callAction(action, { request: postRequest({ intent: "confirm", ...choice }), params });

    expect(listGuests).toHaveBeenCalledWith({ db: true }, "1", "a1");
    const termin = {
      start: Temporal.Instant.from("2026-11-09T15:30:00Z"),
      end: Temporal.Instant.from("2026-11-09T17:00:00Z"),
    };
    expect(vi.mocked(sendTerminSelectedEmail).mock.calls.map(([mail]) => mail)).toEqual([
      {
        to: "person.a@example.com",
        aktenzeichen: "574 C 65412/26",
        court: "Amtsgericht Biberach an der Riß",
        termin,
        appointmentId: "a1",
        participantId: "p1",
        actorId: "1",
      },
      {
        to: "guest.f@example.com",
        aktenzeichen: "574 C 65412/26",
        court: "Amtsgericht Biberach an der Riß",
        termin,
        appointmentId: "a1",
        participantId: "p6",
        actorId: "1",
      },
    ]);
  });

  it("mails no one when the Termin was not confirmed", async () => {
    vi.mocked(confirmAppointment).mockResolvedValue(false);

    await callAction(action, { request: postRequest({ intent: "confirm", ...choice }), params });

    // Only to know who can be ticked.
    expect(listGuests).toHaveBeenCalledTimes(1);
    expect(sendTerminSelectedEmail).not.toHaveBeenCalled();
  });

  it("still shows the confirmation when a mail could not be sent", async () => {
    vi.mocked(sendTerminSelectedEmail).mockResolvedValue(false);

    const response = await callAction(action, {
      request: postRequest({ intent: "confirm", ...choice }),
      params,
    });

    expect(sendTerminSelectedEmail).toHaveBeenCalledTimes(2);
    expect(response.location).toBe("/overview/a1/selected");
  });

  it("still shows the confirmation when the guests cannot be read, and logs ids only", async () => {
    const failure = new Error("database down");
    // The guests are read for the choice, then fail for the mails.
    vi.mocked(listGuests).mockResolvedValueOnce(guests).mockRejectedValueOnce(failure);

    const response = await callAction(action, {
      request: postRequest({ intent: "confirm", ...choice }),
      params,
    });

    expect(response.location).toBe("/overview/a1/selected");
    expect(log.error).toHaveBeenCalledWith(
      { err: failure, appointmentId: "a1" },
      "Failed to notify guests of the chosen Termin",
    );
  });

  it("does not confirm a start outside the window", async () => {
    const response = await callAction(action, {
      request: postRequest({ intent: "confirm", fenster: K0, stunde: "14", minute: "0" }),
      params,
    });

    expect(confirmAppointment).not.toHaveBeenCalled();
    expect(response.location).toBe(
      `/overview/a1/select/startzeit?fenster=${K0}&stunde=14&minute=0`,
    );
  });

  it("shows the detail page when the appointment was confirmed in the meantime", async () => {
    vi.mocked(confirmAppointment).mockResolvedValue(false);

    const response = await callAction(action, {
      request: postRequest({ intent: "confirm", ...choice }),
      params,
    });

    expect(response.location).toBe("/overview/a1");
  });

  it("rejects an unknown intent", async () => {
    for (const fields of [{ intent: "delete", ...choice }, choice]) {
      await expect(action({ request: postRequest(fields), params })).rejects.toMatchObject({
        init: { status: 400 },
      });
    }
    expect(confirmAppointment).not.toHaveBeenCalled();
  });
});

function renderPage() {
  vi.mocked(requireRole).mockResolvedValue(judge);
  vi.mocked(getAppointment).mockResolvedValue(open);
  vi.mocked(confirmAppointment).mockResolvedValue(true);
  const Stub = createRoutesStub([
    {
      path: "/overview/:appointmentId/select/confirm",
      Component: OverviewSelectConfirm,
      loader,
      action,
    },
    { path: "/overview/:appointmentId/select/startzeit", Component: () => <h1>Auswahl</h1> },
    { path: "/overview/:appointmentId/selected", Component: () => <h1>Bestätigt</h1> },
  ]);
  render(<Stub initialEntries={[`/overview/a1/select/confirm${query}`]} />);
}

describe("OverviewSelectConfirm", () => {
  it("summarizes the Aktenzeichen and the chosen Termin", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Bitte überprüfen Sie Ihre Angaben" }),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "Verhandlungsdaten" })).toBeVisible();
    expect(screen.getByText("574 C 65412/26", { selector: "dd" })).toBeVisible();
    expect(screen.getByText("Amtsgericht Biberach an der Riß", { selector: "dd" })).toBeVisible();
    expect(screen.getByText("Rückmeldung spätestens am", { selector: "dt" })).toBeVisible();
    expect(
      screen.getByText("Montag, 2. November 2026, 23:59 Uhr", { selector: "dd" }),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "Ausgewählter Termin" })).toBeVisible();
    expect(screen.getByText(/^\p{L}+, 9\. November 2026 um 16:30$/u)).toBeVisible();
    // Only the Termin can be edited, the Verhandlungsdaten belong to the survey.
    expect(screen.getAllByRole("button", { name: /^Bearbeiten/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Bearbeiten Ausgewählter Termin" })).toBeVisible();
  });

  it("hides and shows all sections", async () => {
    const user = userEvent.setup();
    renderPage();
    const termin = await screen.findByText(/um 16:30$/);

    await user.click(screen.getByRole("button", { name: "Alle ausblenden" }));
    expect(termin).not.toBeVisible();

    await user.click(screen.getByRole("button", { name: "Alle einblenden" }));
    expect(termin).toBeVisible();
  });

  it("goes back to the choice from Zurück", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Zurück" }));
    expect(await screen.findByRole("heading", { name: "Auswahl" })).toBeVisible();
  });

  it("confirms the Termin and shows the result", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Termin bestätigen" }));

    expect(await screen.findByRole("heading", { name: "Bestätigt" })).toBeVisible();
    expect(confirmAppointment).toHaveBeenCalledTimes(1);
  });
});
