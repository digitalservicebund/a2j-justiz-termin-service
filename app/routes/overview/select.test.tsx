import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { getAppointment } from "~/adapters/appointments/appointments.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import { requireRole } from "~/adapters/session/session";
import { toAnsweredSlot } from "~/core/domain/availability";
import { windowKey } from "~/core/domain/availability";
import type { AuthUser } from "~/core/domain/user";

import OverviewSelect, { action, loader } from "./select";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/availability.server", () => ({ readAvailability: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const params = { appointmentId: "a1" };
const url = "http://localhost:3000/overview/a1/select";

// 15:30 to 18:00 and 09:00 to 13:00 Berlin time in September are 13:30 to 16:00 and 07:00 to 11:00 UTC.
const open = {
  id: "a1",
  status: "open" as const,
  aktenzeichen: "574 C 65412/26",
  courtCode: "B2402",
  // A Thursday.
  responseDeadline: "2026-09-10" as string | null,
  slots: [
    { id: "s1", start: new Date("2026-09-17T13:30:00Z"), end: new Date("2026-09-17T16:00:00Z") },
    { id: "s2", start: new Date("2026-09-21T07:00:00Z"), end: new Date("2026-09-21T11:00:00Z") },
  ],
};

// Nobody has answered yet, so every slot is left whole.
const availability = {
  minDurationMinutes: null,
  slots: open.slots.map((slot) => toAnsweredSlot(slot, [])),
};
const [K0, K1] = open.slots.map(({ id, start, end }) => windowKey({ slotId: id, start, end }));

function postRequest(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return new Request(url, { method: "POST", body: form });
}

describe("overview select route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(getAppointment).mockResolvedValue(open);
    vi.mocked(readAvailability).mockResolvedValue(availability);
  });

  it("requires the richter role to load and to submit", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(forbidden);

    await expect(loader({ request: new Request(url), params })).rejects.toBe(forbidden);
    await expect(action({ request: postRequest({}), params })).rejects.toBe(forbidden);
    expect(getAppointment).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown appointment or one of another user", async () => {
    vi.mocked(getAppointment).mockResolvedValue(undefined);

    await expect(loader({ request: new Request(url), params })).rejects.toMatchObject({
      init: { status: 404 },
    });
    await expect(action({ request: postRequest({}), params })).rejects.toMatchObject({
      init: { status: 404 },
    });
    expect(getAppointment).toHaveBeenCalledWith({ db: true }, "1", "a1");
  });

  it.each(["draft", "confirmed", "cancelled"] as const)(
    "sends a %s appointment back to its detail page",
    async (status) => {
      vi.mocked(getAppointment).mockResolvedValue({ ...open, status });

      for (const run of [
        () => callLoader(loader, { request: new Request(url), params }),
        () =>
          callAction(action, {
            request: postRequest({ fenster: K0, stunde: "16", minute: "0" }),
            params,
          }),
      ]) {
        const thrown = await run();
        expect(thrown).toMatchObject({ thrown: true, location: "/overview/a1" });
      }
    },
  );

  it("offers only what the answers left of the slots", async () => {
    // A guest can attend the first slot from 16:00 to 17:30 only and the second not at all.
    const smaller = {
      start: new Date("2026-09-17T14:00:00Z"),
      end: new Date("2026-09-17T15:30:00Z"),
    };
    const guest = { participantId: "p1", name: "Guest A" };
    vi.mocked(readAvailability).mockResolvedValue({
      minDurationMinutes: 60,
      slots: [
        toAnsweredSlot(open.slots[0]!, [{ ...guest, available: true, windows: [smaller] }], 60),
        toAnsweredSlot(open.slots[1]!, [{ ...guest, available: false, windows: [] }], 60),
      ],
    });
    const key = windowKey({ slotId: "s1", ...smaller });

    const result = await loader({ request: new Request(url), params });
    expect(result.windows).toEqual([
      { key, label: "Donnerstag, 17. September 2026 von 16:00 bis 17:30" },
    ]);

    // The whole slot cannot be chosen any more, and the start has to leave the minimum duration.
    const whole = await action({
      request: postRequest({ fenster: K0, stunde: "16", minute: "0" }),
      params,
    });
    expect(whole).toMatchObject({
      init: { status: 400 },
      data: { errors: { slot: expect.any(String) } },
    });
    const late = await action({
      request: postRequest({ fenster: key, stunde: "16", minute: "31" }),
      params,
    });
    expect(late).toMatchObject({
      init: { status: 400 },
      data: { errors: { start: expect.stringContaining("16:30") } },
    });
    const fits = await callAction(action, {
      request: postRequest({ fenster: key, stunde: "16", minute: "30" }),
      params,
    });
    expect(fits.status).toBe(302);
  });

  it("returns the Rückmeldedatum, or none for an older Terminanfrage", async () => {
    expect(await loader({ request: new Request(url), params })).toMatchObject({
      responseDeadline: "2026-09-10",
    });

    vi.mocked(getAppointment).mockResolvedValue({ ...open, responseDeadline: null });
    expect(await loader({ request: new Request(url), params })).toMatchObject({
      responseDeadline: null,
    });
  });

  it("lists the windows and brings an earlier choice along", async () => {
    const result = await loader({
      request: new Request(`${url}?fenster=${K1}&stunde=10&minute=15`),
      params,
    });

    expect(result).toMatchObject({
      aktenzeichen: "574 C 65412/26",
      windows: [
        { key: K0, label: "Donnerstag, 17. September 2026 von 15:30 bis 18:00" },
        { key: K1, label: "Montag, 21. September 2026 von 09:00 bis 13:00" },
      ],
      values: { slot: K1, hour: "10", minute: "15" },
    });
  });

  it("picks the Zeitfenster the page of a Zeitfenster names", async () => {
    const result = await loader({ request: new Request(`${url}?zeitfenster=s2`), params });

    expect(result.values).toEqual({ slot: K1, hour: "", minute: "" });
  });

  it("picks nothing for an unknown Zeitfenster or one with nothing left, and keeps an earlier choice", async () => {
    vi.mocked(readAvailability).mockResolvedValue({
      minDurationMinutes: null,
      slots: [
        toAnsweredSlot(open.slots[0]!, []),
        toAnsweredSlot(open.slots[1]!, [
          { participantId: "p1", name: "Guest A", available: false, windows: [] },
        ]),
      ],
    });

    for (const search of ["zeitfenster=s9", "zeitfenster=s2"]) {
      const result = await loader({ request: new Request(`${url}?${search}`), params });
      expect(result.values.slot).toBe("");
    }
    const earlier = await loader({
      request: new Request(`${url}?fenster=${K0}&zeitfenster=s2`),
      params,
    });
    expect(earlier.values.slot).toBe(K0);
  });

  it("continues to the review with a valid choice", async () => {
    const response = await callAction(action, {
      request: postRequest({ fenster: K0, stunde: "16", minute: "30" }),
      params,
    });

    expect(response.status).toBe(302);
    expect(response.location).toBe(`/overview/a1/select/confirm?fenster=${K0}&stunde=16&minute=30`);
  });

  it("answers 400 with the entered values when the start lies outside the window", async () => {
    const response = (await action({
      request: postRequest({ fenster: K0, stunde: "19", minute: "0" }),
      params,
    })) as { init: { status: number }; data: unknown };

    expect(response.init.status).toBe(400);
    expect(response.data).toEqual({
      values: { slot: K0, hour: "19", minute: "0" },
      errors: { start: "Die Startzeit muss zwischen 15:30 und 18:00 liegen." },
    });
  });
});

function renderPage(initialEntry = "/overview/a1/select") {
  vi.mocked(requireRole).mockResolvedValue(judge);
  vi.mocked(getAppointment).mockResolvedValue(open);
  const Stub = createRoutesStub([
    { path: "/overview/:appointmentId/select", Component: OverviewSelect, loader, action },
    { path: "/overview/:appointmentId/select/confirm", Component: () => <h1>Prüfen</h1> },
    { path: "/overview", Component: () => <h1>Übersicht</h1> },
  ]);
  render(<Stub initialEntries={[initialEntry]} />);
}

describe("OverviewSelect", () => {
  it("shows the Aktenzeichen, the windows and the start time fields", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Wählen Sie ein Datum und eine Startzeit aus",
      }),
    ).toBeVisible();
    expect(screen.getByText("574 C 65412/26")).toBeVisible();
    expect(screen.getByText("Gericht")).toBeVisible();
    expect(screen.getByText("Amtsgericht Biberach an der Riß")).toBeVisible();
    expect(screen.getByRole("group", { name: "Zeitfenster" })).toBeVisible();
    expect(
      screen.getByRole("radio", { name: "Donnerstag, 17. September 2026 von 15:30 bis 18:00" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("radio", { name: "Montag, 21. September 2026 von 09:00 bis 13:00" }),
    ).toBeVisible();
    expect(screen.getByRole("group", { name: "Startzeit" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Stunde" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Minute" })).toHaveValue("");
    expect(screen.getByRole("link", { name: "Abbrechen" })).toHaveAttribute("href", "/overview");
  });

  it("shows when the guests were asked to answer by", async () => {
    renderPage();

    expect(await screen.findByText("Rückmeldung spätestens am", { selector: "dt" })).toBeVisible();
    expect(
      screen.getByText("Donnerstag, 10. September 2026, 23:59 Uhr", { selector: "dd" }),
    ).toBeVisible();
  });

  it("restores an earlier choice", async () => {
    renderPage(`/overview/a1/select?fenster=${K1}&stunde=10&minute=15`);

    expect(
      await screen.findByRole("radio", { name: "Montag, 21. September 2026 von 09:00 bis 13:00" }),
    ).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Stunde" })).toHaveValue("10");
    expect(screen.getByRole("textbox", { name: "Minute" })).toHaveValue("15");
  });

  it("opens with the Zeitfenster of the page it came from picked", async () => {
    renderPage("/overview/a1/select?zeitfenster=s2");

    expect(
      await screen.findByRole("radio", { name: "Montag, 21. September 2026 von 09:00 bis 13:00" }),
    ).toBeChecked();
    expect(
      screen.getByRole("radio", { name: "Donnerstag, 17. September 2026 von 15:30 bis 18:00" }),
    ).not.toBeChecked();
  });

  it("asks for a window and a start time when nothing is entered", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Weiter" }));

    expect(await screen.findByText("Wählen Sie ein Zeitfenster aus.")).toBeVisible();
    expect(screen.queryByText("Prüfen")).not.toBeInTheDocument();
  });

  it("explains that the start has to lie within the chosen window", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("radio", {
        name: "Donnerstag, 17. September 2026 von 15:30 bis 18:00",
      }),
    );
    await user.type(screen.getByRole("textbox", { name: "Stunde" }), "19");
    await user.type(screen.getByRole("textbox", { name: "Minute" }), "00");
    await user.click(screen.getByRole("button", { name: "Weiter" }));

    expect(
      await screen.findByText("Die Startzeit muss zwischen 15:30 und 18:00 liegen."),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Stunde" })).toBeInvalid();
    expect(screen.getByRole("textbox", { name: "Stunde" })).toHaveValue("19");
  });

  it("continues to the review with a valid choice", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("radio", {
        name: "Donnerstag, 17. September 2026 von 15:30 bis 18:00",
      }),
    );
    await user.type(screen.getByRole("textbox", { name: "Stunde" }), "16");
    await user.type(screen.getByRole("textbox", { name: "Minute" }), "00");
    await user.click(screen.getByRole("button", { name: "Weiter" }));

    expect(await screen.findByRole("heading", { name: "Prüfen" })).toBeVisible();
  });
});
