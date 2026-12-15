import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { getAppointment } from "~/adapters/appointments/appointments.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import { listGuests } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { getHearingSchedule } from "~/adapters/users/sitzungstage.server";
import { toAnsweredSlot, windowKey } from "~/core/domain/availability";
import type { AuthUser } from "~/core/domain/user";

import StartTime, { action, loader } from "./select.start";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/availability.server", () => ({ readAvailability: vi.fn() }));
vi.mock("~/adapters/appointments/invitations.server", () => ({ listGuests: vi.fn() }));
vi.mock("~/adapters/users/sitzungstage.server", () => ({ getHearingSchedule: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const params = { appointmentId: "a1" };
const url = "http://localhost:3000/overview/a1/select/startzeit";

// 10:00 to 14:00 Berlin time on Thursday 14 January 2027 is 09:00 to 13:00 UTC.
const slot = {
  id: "s1",
  start: Temporal.Instant.from("2027-01-14T09:00:00Z"),
  end: Temporal.Instant.from("2027-01-14T13:00:00Z"),
};
// Person A can make 10:00 to 11:30 only.
const narrowed = { start: slot.start, end: Temporal.Instant.from("2027-01-14T10:30:00Z") };

const open = {
  id: "a1",
  status: "open" as const,
  aktenzeichen: "574 C 65412/26",
  responseDeadline: Temporal.PlainDate.from("2027-01-04") as Temporal.PlainDate | null,
  slots: [slot],
};

const K_NARROWED = windowKey({ slotId: "s1", ...narrowed });
const K_WHOLE = windowKey({ slotId: "s1", ...slot });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(judge);
  vi.mocked(getAppointment).mockResolvedValue(open);
  vi.mocked(listGuests).mockResolvedValue([
    { id: "p1", email: "person.a@example.com", safeId: null, name: "Person A", invitations: [] },
  ]);
  vi.mocked(readAvailability).mockResolvedValue({
    minDurationMinutes: null,
    slots: [
      toAnsweredSlot(slot, [
        { participantId: "p1", name: "Person A", available: true, windows: [narrowed] },
      ]),
    ],
  });
  vi.mocked(getHearingSchedule).mockResolvedValue({ hours: null, sitzungstage: [] });
});

const get = (search: string) =>
  callLoader(loader, { request: new Request(`${url}?${search}`), params });

function post(search: string, fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of new URLSearchParams(search)) form.append(key, value);
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return callAction(action, {
    request: new Request(url, { method: "POST", body: form }),
    params,
  });
}

describe("Startzeit loader", () => {
  it("answers 404 for the appointment of another judge", async () => {
    vi.mocked(getAppointment).mockResolvedValue(undefined);

    expect(await get(`fenster=${K_NARROWED}`)).toMatchObject({ thrown: true, status: 404 });
  });

  it("prefills the start of the window and says when the Termin can start", async () => {
    const result = await get(`fenster=${K_NARROWED}`);

    expect(result.data).toMatchObject({
      window: { date: "Donnerstag, 14. Januar 2027", time: "10:00 bis 11:30" },
      hint: "Startzeit zwischen 10:00 und 11:30",
      values: { slot: K_NARROWED, hour: "10", minute: "00" },
      hidden: `fenster=${K_NARROWED}`,
      overviewSearch: "",
    });
  });

  it("keeps an earlier Startzeit, coming back from the review", async () => {
    const result = await get(`fenster=${K_NARROWED}&stunde=10&minute=15`);

    expect(result.data).toMatchObject({ values: { slot: K_NARROWED, hour: "10", minute: "15" } });
  });

  it("ends the hint where the Mindestdauer still fits", async () => {
    const result = await get(`fenster=${K_NARROWED}&stunden=1`);

    expect(result.data).toMatchObject({ hint: "Startzeit zwischen 10:00 und 10:30" });
  });

  it("offers a window that only the ticked people leave", async () => {
    const result = await get(`fenster=${K_WHOLE}&pflicht=`);

    expect(result.data).toMatchObject({
      window: { time: "10:00 bis 14:00" },
      hidden: `fenster=${K_WHOLE}&pflicht=`,
      overviewSearch: "pflicht=",
    });
  });

  it("sends a window the filters do not leave back to the windows", async () => {
    // Person A is required by default, so the whole slot is not left.
    expect(await get(`fenster=${K_WHOLE}&zeit=vormittags`)).toMatchObject({
      thrown: true,
      location: "/overview/a1/select?zeit=vormittags",
    });
    expect(await get("fenster=made-up")).toMatchObject({
      thrown: true,
      location: "/overview/a1/select",
    });
  });
});

describe("Startzeit action", () => {
  it("continues to the review with the filters", async () => {
    const result = await post(`fenster=${K_WHOLE}&pflicht=`, { stunde: "12", minute: "30" });

    expect(result).toMatchObject({
      status: 302,
      location: `/overview/a1/select/confirm?fenster=${K_WHOLE}&stunde=12&minute=30&pflicht=`,
    });
  });

  it("rejects a start outside the window or one that leaves less than the Mindestdauer", async () => {
    expect(await post(`fenster=${K_NARROWED}`, { stunde: "12", minute: "00" })).toMatchObject({
      status: 400,
      data: { errors: { start: "Die Startzeit muss zwischen 10:00 und 11:30 liegen." } },
    });
    expect(
      await post(`fenster=${K_NARROWED}&stunden=1`, { stunde: "10", minute: "45" }),
    ).toMatchObject({
      status: 400,
      data: {
        values: { slot: K_NARROWED, hour: "10", minute: "45" },
        errors: {
          start: "Die Startzeit darf nicht nach 10:30 liegen, damit mindestens 60 Minuten bleiben.",
        },
      },
    });
    expect(await post(`fenster=${K_NARROWED}`, { stunde: "", minute: "" })).toMatchObject({
      status: 400,
      data: { errors: { start: "Geben Sie eine gültige Startzeit an." } },
    });
  });

  it("sends a window that tampered filters do not leave back to the windows", async () => {
    // The whole slot is only left when Person A is not required.
    expect(await post(`fenster=${K_WHOLE}`, { stunde: "12", minute: "30" })).toMatchObject({
      status: 302,
      location: "/overview/a1/select",
    });
  });
});

function Confirm() {
  const { search } = useLocation();
  return <h1>Prüfen {search}</h1>;
}

function renderPage(search = `fenster=${K_NARROWED}`) {
  const Stub = createRoutesStub([
    { path: "/overview/:appointmentId/select/startzeit", Component: StartTime, loader, action },
    { path: "/overview/:appointmentId/select/confirm", Component: Confirm },
  ]);
  render(<Stub initialEntries={[`/overview/a1/select/startzeit?${search}`]} />);
}

describe("StartTime", () => {
  it("shows the window and the prefilled Startzeit", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Wählen Sie eine Startzeit aus" }),
    ).toBeVisible();
    expect(screen.getByText("Donnerstag, 14. Januar 2027")).toBeVisible();
    expect(screen.getByText("10:00 bis 11:30")).toBeVisible();
    expect(screen.getByRole("group", { name: "Startzeit" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Stunde" })).toHaveValue("10");
    expect(screen.getByRole("textbox", { name: "Minute" })).toHaveValue("00");
    expect(screen.getByText("Startzeit zwischen 10:00 und 11:30")).toBeVisible();
    expect(screen.getByRole("link", { name: "Abbrechen" })).toHaveAttribute(
      "href",
      "/overview/a1/select",
    );
  });

  it("explains that the start has to lie within the window", async () => {
    const user = userEvent.setup();
    renderPage();

    const hour = await screen.findByRole("textbox", { name: "Stunde" });
    await user.clear(hour);
    await user.type(hour, "13");
    await user.click(screen.getByRole("button", { name: "Weiter" }));

    expect(
      await screen.findByText("Die Startzeit muss zwischen 10:00 und 11:30 liegen."),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Stunde" })).toBeInvalid();
    expect(screen.getByRole("textbox", { name: "Stunde" })).toHaveValue("13");
  });

  it("continues to the review with the window and the filters", async () => {
    const user = userEvent.setup();
    renderPage(`fenster=${K_WHOLE}&pflicht=`);

    await user.click(await screen.findByRole("button", { name: "Weiter" }));

    expect(
      await screen.findByRole("heading", {
        name: `Prüfen ?fenster=${K_WHOLE}&stunde=10&minute=00&pflicht=`,
      }),
    ).toBeVisible();
  });
});
