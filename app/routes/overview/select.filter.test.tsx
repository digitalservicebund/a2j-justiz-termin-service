import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import { getAppointment } from "~/adapters/appointments/appointments.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import { listGuests } from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { getHearingSchedule } from "~/adapters/users/sitzungstage.server";
import { toAnsweredSlot } from "~/core/domain/availability";
import type { AuthUser } from "~/core/domain/user";

import ReviewFilters, { loader } from "./select.filter";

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
const url = "http://localhost:3000/overview/a1/select/filter";

const slot = {
  id: "s1",
  start: Temporal.Instant.from("2026-09-17T13:30:00Z"),
  end: Temporal.Instant.from("2026-09-17T16:00:00Z"),
};

const open = {
  id: "a1",
  status: "open" as const,
  aktenzeichen: "574 C 65412/26",
  responseDeadline: Temporal.PlainDate.from("2026-09-10") as Temporal.PlainDate | null,
  slots: [slot],
};

// A Sitzungstag on Thursday.
const thursday = { id: "st1", weekday: 4 as const, hours: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(judge);
  vi.mocked(getAppointment).mockResolvedValue(open);
  vi.mocked(listGuests).mockResolvedValue([
    { id: "p1", email: "person.a@example.com", safeId: null, name: "Person A", invitations: [] },
    { id: "p2", email: "person.b@example.com", safeId: null, name: null, invitations: [] },
  ]);
  // Guest C answered behind the general link.
  vi.mocked(readAvailability).mockResolvedValue({
    minDurationMinutes: null,
    slots: [
      toAnsweredSlot(slot, [
        { participantId: "u1", name: "Guest C", available: true, windows: [slot] },
      ]),
    ],
  });
  vi.mocked(getHearingSchedule).mockResolvedValue({
    hours: null,
    sitzungstage: [thursday],
  });
});

const load = (search = "") =>
  loader({ request: new Request(`${url}${search ? `?${search}` : ""}`), params });

describe("filter page loader", () => {
  it("answers 404 for the appointment of another judge", async () => {
    vi.mocked(getAppointment).mockResolvedValue(undefined);

    expect(await callLoader(loader, { request: new Request(url), params })).toMatchObject({
      thrown: true,
      status: 404,
    });
  });

  it("sends a closed appointment back to its detail page", async () => {
    vi.mocked(getAppointment).mockResolvedValue({ ...open, status: "confirmed" });

    expect(await callLoader(loader, { request: new Request(url), params })).toMatchObject({
      thrown: true,
      location: "/overview/a1",
    });
  });

  it("ticks everyone, including people behind the general link, by default", async () => {
    const result = await load();

    expect(result.people).toEqual([
      { id: "p1", label: "Person A", checked: true },
      { id: "p2", label: "person.b@example.com", checked: true },
      { id: "u1", label: "Guest C", checked: true },
    ]);
    expect(result).toMatchObject({
      timeOfDay: "any",
      hasSitzungstage: true,
      sitzungstageOnly: true,
      duration: { hours: "", minutes: "" },
      error: null,
      action: "/overview/a1/select",
      overviewSearch: "",
    });
  });

  it("fills in the filters of the search", async () => {
    const result = await load("pflicht=&pflicht=u1&zeit=vormittags&wochentag=alle&stunden=1");

    expect(result.people.map(({ checked }) => checked)).toEqual([false, false, true]);
    expect(result).toMatchObject({
      timeOfDay: "morning",
      sitzungstageOnly: false,
      duration: { hours: "1", minutes: "" },
      overviewSearch: "pflicht=u1&zeit=vormittags&wochentag=alle&stunden=1",
    });
  });

  it("says when the Mindestdauer is no duration, and cancels without it", async () => {
    const result = await load("zeit=nachmittags&stunden=1&minuten=75");

    expect(result.error).toBe(
      "Geben Sie die Mindestdauer in ganzen Stunden und Minuten an, zum Beispiel 1 und 30. Die Minuten liegen zwischen 0 und 59.",
    );
    expect(result.overviewSearch).toBe("zeit=nachmittags");
  });

  it("hides the Wochentag without Sitzungstage", async () => {
    vi.mocked(getHearingSchedule).mockResolvedValue({ hours: null, sitzungstage: [] });

    expect(await load()).toMatchObject({ hasSitzungstage: false });
  });
});

function Overview() {
  const { search } = useLocation();
  return <h1>Zeitfenster {search}</h1>;
}

function renderPage(initialEntry = "/overview/a1/select/filter") {
  const Stub = createRoutesStub([
    { path: "/overview/:appointmentId/select/filter", Component: ReviewFilters, loader },
    { path: "/overview/:appointmentId/select", Component: Overview },
  ]);
  render(<Stub initialEntries={[initialEntry]} />);
}

describe("ReviewFilters", () => {
  it("shows every filter with its defaults", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Passen Sie die Filter an" }),
    ).toBeVisible();
    expect(screen.getByRole("group", { name: "Teilnahmepflicht" })).toBeVisible();
    for (const name of ["Person A", "person.b@example.com", "Guest C"]) {
      expect(screen.getByRole("checkbox", { name })).toBeChecked();
    }
    const timeOfDay = within(screen.getByRole("group", { name: "Zeitliche Präferenz" }));
    expect(timeOfDay.getByRole("radio", { name: "Keine Präferenz" })).toBeChecked();
    expect(timeOfDay.getByRole("radio", { name: "Vormittags" })).not.toBeChecked();
    expect(timeOfDay.getByRole("radio", { name: "Nachmittags" })).not.toBeChecked();
    const weekday = within(screen.getByRole("group", { name: "Wochentag" }));
    expect(weekday.getByRole("radio", { name: "Sitzungstage" })).toBeChecked();
    expect(weekday.getByRole("radio", { name: "Keine Präferenz" })).not.toBeChecked();
    expect(screen.getByRole("group", { name: "Mindestdauer - Optional" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Stunden" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Minuten" })).toHaveValue("");
    expect(screen.getByRole("link", { name: "Abbrechen" })).toHaveAttribute(
      "href",
      "/overview/a1/select",
    );
  });

  it("leaves out the Wochentag without Sitzungstage", async () => {
    vi.mocked(getHearingSchedule).mockResolvedValue({ hours: null, sitzungstage: [] });
    renderPage();

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("group", { name: "Wochentag" })).not.toBeInTheDocument();
  });

  it("shows the error of a Mindestdauer that is no duration", async () => {
    renderPage("/overview/a1/select/filter?minuten=75");

    expect(
      await screen.findByText(/Geben Sie die Mindestdauer in ganzen Stunden und Minuten an/),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Minuten" })).toBeInvalid();
    expect(screen.getByRole("textbox", { name: "Minuten" })).toHaveValue("75");
  });

  it("saves the filters into the address of the windows", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("checkbox", { name: "Person A" }));
    await user.click(screen.getByRole("radio", { name: "Nachmittags" }));
    await user.click(
      within(screen.getByRole("group", { name: "Wochentag" })).getByRole("radio", {
        name: "Keine Präferenz",
      }),
    );
    await user.type(screen.getByRole("textbox", { name: "Stunden" }), "1");
    await user.click(screen.getByRole("button", { name: "Speichern" }));

    expect(
      await screen.findByRole("heading", {
        name: "Zeitfenster ?pflicht=&pflicht=p2&pflicht=u1&zeit=nachmittags&wochentag=alle&stunden=1&minuten=",
      }),
    ).toBeVisible();
  });

  it("keeps nobody ticked apart from the default", async () => {
    const user = userEvent.setup();
    renderPage();

    for (const name of ["Person A", "person.b@example.com", "Guest C"]) {
      await user.click(await screen.findByRole("checkbox", { name }));
    }
    await user.click(screen.getByRole("button", { name: "Speichern" }));

    expect(
      await screen.findByRole("heading", { name: /^Zeitfenster \?pflicht=&zeit=keine/ }),
    ).toBeVisible();
  });
});
