import { fireEvent, render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { listAbsences, listAppointmentAbsences } from "~/adapters/appointments/absences.server";
import { getAppointment } from "~/adapters/appointments/appointments.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import {
  findInvitee,
  listGuests,
  recordInvitation,
  type Guest,
} from "~/adapters/appointments/invitations.server";
import { findAppointmentParticipant } from "~/adapters/appointments/participants.server";
import { requireRole } from "~/adapters/session/session";
import { toAnsweredSlot } from "~/core/domain/availability";
import type { AuthUser } from "~/core/domain/user";
import { sendInvitationEmail } from "~/lib/email/send-invitation-email";

import PersonAnswers, { action, loader } from "./person";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/participants.server", () => ({
  findAppointmentParticipant: vi.fn(),
}));
vi.mock("~/adapters/appointments/absences.server", () => ({
  listAbsences: vi.fn(),
  listAppointmentAbsences: vi.fn(),
}));
vi.mock("~/adapters/appointments/availability.server", () => ({ readAvailability: vi.fn() }));
vi.mock("~/adapters/appointments/invitations.server", () => ({
  listGuests: vi.fn(),
  findInvitee: vi.fn(),
  recordInvitation: vi.fn(),
  settleErvInvitation: vi.fn(),
}));
vi.mock("~/lib/email/send-invitation-email", () => ({ sendInvitationEmail: vi.fn() }));
vi.mock("~/lib/erv/send-erv-invitation", () => ({ sendErvInvitation: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const params = { appointmentId: "a1", participantId: "p1" };
const url = "http://localhost:3000/overview/a1/verfahrensbeteiligte/p1/angaben";

// 10:00 to 14:00 and 09:00 to 11:00 Berlin time in January are an hour earlier in UTC.
const slots = [
  {
    id: "s2",
    start: Temporal.Instant.from("2099-01-16T08:00:00Z"),
    end: Temporal.Instant.from("2099-01-16T10:00:00Z"),
  },
  {
    id: "s1",
    start: Temporal.Instant.from("2099-01-14T09:00:00Z"),
    end: Temporal.Instant.from("2099-01-14T13:00:00Z"),
  },
];

const open = {
  id: "a1",
  status: "open" as const,
  universalToken: "tok1",
  aktenzeichen: "574 C 65412/26",
  courtCode: "B2402",
  responseDeadline: Temporal.PlainDate.from("2099-01-05"),
  slots,
};

const personA = {
  id: "p1",
  email: "person.a@example.com",
  safeId: null,
  name: "Person A",
  viaGeneralLink: false,
};

const guestA: Guest = {
  id: "p1",
  email: "person.a@example.com",
  safeId: null,
  name: "Person A",
  invitations: [{ channel: "email", at: Temporal.Now.instant(), status: "failed" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(judge);
  vi.mocked(getAppointment).mockResolvedValue(open);
  vi.mocked(findAppointmentParticipant).mockResolvedValue(personA);
  vi.mocked(listGuests).mockResolvedValue([guestA]);
  vi.mocked(listAppointmentAbsences).mockResolvedValue([]);
  vi.mocked(listAbsences).mockResolvedValue([
    {
      id: "x1",
      start: Temporal.PlainDate.from("2098-12-22"),
      end: Temporal.PlainDate.from("2099-01-10"),
    },
    {
      id: "x2",
      start: Temporal.PlainDate.from("2099-02-19"),
      end: Temporal.PlainDate.from("2099-02-19"),
    },
  ]);
  vi.mocked(readAvailability).mockResolvedValue({
    minDurationMinutes: null,
    slots: [
      toAnsweredSlot(slots[1]!, [
        {
          participantId: "p1",
          name: "Person A",
          available: true,
          windows: [{ start: slots[1]!.start, end: Temporal.Instant.from("2099-01-14T11:00:00Z") }],
        },
      ]),
      toAnsweredSlot(slots[0]!, [
        { participantId: "p1", name: "Person A", available: false, windows: [] },
      ]),
    ],
  });
});

describe("person page loader", () => {
  it("answers 403 to a user who is no judge, such as a party", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(forbidden);

    await expect(loader({ request: new Request(url), params })).rejects.toBe(forbidden);
    expect(requireRole).toHaveBeenCalledWith(expect.any(Request), "richter");
    expect(getAppointment).not.toHaveBeenCalled();
    expect(findAppointmentParticipant).not.toHaveBeenCalled();
  });

  it("answers 404 for the appointment of another judge or to an administrator", async () => {
    vi.mocked(getAppointment).mockResolvedValue(undefined);

    const result = await callLoader(loader, { request: new Request(url), params });

    expect(result).toMatchObject({ thrown: true, status: 404 });
    expect(getAppointment).toHaveBeenCalledWith({ db: true }, "1", "a1");
    expect(findAppointmentParticipant).not.toHaveBeenCalled();
  });

  it("answers 404 for a person who is not one of the appointment", async () => {
    vi.mocked(findAppointmentParticipant).mockResolvedValue(undefined);

    const result = await callLoader(loader, { request: new Request(url), params });

    expect(result).toMatchObject({ thrown: true, status: 404 });
    expect(findAppointmentParticipant).toHaveBeenCalledWith({ db: true }, "1", "a1", "p1");
  });

  it("sends a draft back to its review", async () => {
    vi.mocked(getAppointment).mockResolvedValue({ ...open, status: "draft" });

    const result = await callLoader(loader, { request: new Request(url), params });

    expect(result).toMatchObject({ thrown: true, status: 302, location: "/overview/a1/confirm" });
  });

  it("returns the answers per Zeitfenster by start, the Abwesenheiten and the invitations", async () => {
    const result = await loader({ request: new Request(url), params });

    expect(listAbsences).toHaveBeenCalledWith({ db: true }, "p1");
    expect(result).toMatchObject({
      appointment: { id: "a1", aktenzeichen: "574 C 65412/26", responseDeadline: "2099-01-05" },
      person: personA,
      slots: [
        { id: "s1", date: "Mittwoch, 14. Januar 2099", status: "Verfügbar von 10:00 bis 12:00" },
        { id: "s2", date: "Freitag, 16. Januar 2099", status: "Nicht verfügbar" },
      ],
      absences: [
        { id: "x1", label: "22. Dezember 2098 bis 10. Januar 2099" },
        { id: "x2", label: "19. Februar 2099" },
      ],
      invitations: [{ label: "Per E-Mail: nicht gesendet", state: "failed", resend: "email" }],
      ervPdf: null,
    });
  });

  it("has no invitations for a person behind the general link", async () => {
    vi.mocked(findAppointmentParticipant).mockResolvedValue({
      ...personA,
      id: "u1",
      email: null,
      name: "Person D",
      viaGeneralLink: true,
    });

    const result = await loader({
      request: new Request(url),
      params: { ...params, participantId: "u1" },
    });

    expect(result.invitations).toBeNull();
  });

  it("does not offer to send again once the survey is closed", async () => {
    vi.mocked(getAppointment).mockResolvedValue({ ...open, status: "confirmed" });

    const result = await loader({ request: new Request(url), params });

    expect(result.invitations?.[0]?.resend).toBeUndefined();
  });
});

const post = (intent: string) =>
  new Request(url, { method: "POST", body: new URLSearchParams({ intent }) });

describe("person page action", () => {
  it("sends an invitation again and shows the person again", async () => {
    vi.mocked(findInvitee).mockResolvedValue({
      id: "p1",
      name: "Person A",
      email: "person.a@example.com",
      safeId: null,
      token: "tok-p1",
      aktenzeichen: "574 C 65412/26",
      courtCode: null,
      responseDeadline: null,
      slots,
    });
    vi.mocked(sendInvitationEmail).mockResolvedValue(true);
    vi.mocked(recordInvitation).mockResolvedValue(true);

    const result = await callAction(action, { request: post("resend-email:p1"), params });

    expect(result).toMatchObject({
      status: 302,
      location: "/overview/a1/verfahrensbeteiligte/p1/angaben#einladung",
    });
  });

  it("answers 403 to anyone but a judge", async () => {
    vi.mocked(requireRole).mockRejectedValue(new Response("Forbidden", { status: 403 }));

    const result = await callAction(action, { request: post("resend-email:p1"), params });

    expect(result).toMatchObject({ thrown: true, status: 403 });
    expect(recordInvitation).not.toHaveBeenCalled();
  });
});

function renderPage(path = "/overview/a1/verfahrensbeteiligte/p1/angaben") {
  const Stub = createRoutesStub([
    {
      path: "/overview/:appointmentId/verfahrensbeteiligte/:participantId/angaben",
      Component: PersonAnswers,
      loader,
      action,
    },
  ]);
  return render(<Stub initialEntries={[path]} />);
}

describe("PersonAnswers", () => {
  it("names the person, how to reach them and the way back", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Person A" })).toBeVisible();
    expect(screen.getByText("Verfahrensbeteiligte", { selector: "p" })).toBeVisible();
    expect(screen.getByText("person.a@example.com")).toBeVisible();
    expect(screen.getByRole("link", { name: "Zur Terminanfrage" })).toHaveAttribute(
      "href",
      "/overview/a1",
    );
    const sidebar = screen.getByRole("complementary", { name: "Terminanfrage" });
    expect(within(sidebar).getByText("574 C 65412/26")).toBeVisible();
    expect(within(sidebar).getByText("Amtsgericht Biberach an der Riß")).toBeVisible();
    expect(within(sidebar).getByText("Montag, 5. Januar 2099, 23:59 Uhr")).toBeVisible();
    const crumbs = screen.getByRole("navigation", { name: "Brotkrumen" });
    expect(within(crumbs).getByRole("link", { name: "Terminanfrage" })).toHaveAttribute(
      "href",
      "/overview/a1",
    );
    expect(within(crumbs).getByText("Verfahrensbeteiligte")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("names a person without a name by the address", async () => {
    vi.mocked(findAppointmentParticipant).mockResolvedValue({ ...personA, name: null });
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "person.a@example.com" }),
    ).toBeVisible();
    expect(screen.getAllByText("person.a@example.com")).toHaveLength(1);
  });

  it("shows the status per Zeitfenster and the Abwesenheiten", async () => {
    renderPage();

    const table = await screen.findByRole("table", { name: "Zeitfenster" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Datum", "Uhrzeit", "Status"]);
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell").at(-1)?.textContent),
    ).toEqual(["Verfügbar von 10:00 bis 12:00", "Nicht verfügbar"]);
    const absences = screen.getByRole("heading", { name: "Abwesenheiten" }).closest("section")!;
    expect(
      within(absences)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["22. Dezember 2098 bis 10. Januar 2099", "19. Februar 2099"]);
  });

  it("says when the person shared no Abwesenheiten", async () => {
    vi.mocked(listAbsences).mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("Keine Abwesenheiten geteilt.")).toBeVisible();
  });

  it("sends a failed invitation again from here and says when that fails too", async () => {
    vi.mocked(findInvitee).mockResolvedValue({
      id: "p1",
      name: "Person A",
      email: "person.a@example.com",
      safeId: null,
      token: "tok-p1",
      aktenzeichen: "574 C 65412/26",
      courtCode: null,
      responseDeadline: null,
      slots,
    });
    vi.mocked(recordInvitation).mockResolvedValue(true);
    vi.mocked(sendInvitationEmail).mockResolvedValue(false);
    renderPage();

    const section = (await screen.findByRole("heading", { name: "Einladung" })).closest("section")!;
    expect(within(section).getByText("Per E-Mail: nicht gesendet")).toBeVisible();
    fireEvent.click(
      within(section).getByRole("button", { name: "Erneut senden per E-Mail an Person A" }),
    );

    expect(
      await screen.findByText("Die Einladung an Person A konnte nicht gesendet werden."),
    ).toBeVisible();
  });

  it("says that a person answered behind the general link, without an invitation", async () => {
    vi.mocked(findAppointmentParticipant).mockResolvedValue({
      id: "u1",
      email: null,
      safeId: null,
      name: "Person D",
      viaGeneralLink: true,
    });
    renderPage("/overview/a1/verfahrensbeteiligte/u1/angaben");

    expect(await screen.findByRole("heading", { level: 1, name: "Person D" })).toBeVisible();
    expect(screen.getByText("Hat über den allgemeinen Link geantwortet.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Einladung" })).toBeNull();
  });
});
