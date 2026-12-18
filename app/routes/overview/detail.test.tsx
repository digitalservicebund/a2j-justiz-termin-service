import { fireEvent, render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { listAppointmentAbsences } from "~/adapters/appointments/absences.server";
import { getAppointment } from "~/adapters/appointments/appointments.server";
import { readAvailability } from "~/adapters/appointments/availability.server";
import {
  findInvitee,
  listGuests,
  recordInvitation,
  settleErvInvitation,
  type Guest,
  type Invitee,
} from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { toAnsweredSlot, type SlotResponse } from "~/core/domain/availability";
import { ERV_REPLY_TIMEOUT_MS } from "~/core/domain/invitation";
import type { AuthUser } from "~/core/domain/user";
import { sendInvitationEmail } from "~/lib/email/send-invitation-email";
import { sendErvInvitation } from "~/lib/erv/send-erv-invitation";

import OverviewDetail, { action, loader } from "./detail";
import { loadGuestRows } from "./invite.server";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/absences.server", () => ({ listAppointmentAbsences: vi.fn() }));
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

const params = { appointmentId: "a1" };
const SAFE_ID = "DE.Example.00000000-0000-4000-8000-000000000001.0001";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const request = () => new Request("http://localhost:3000/overview/a1");

// 10:00 and 14:00 Berlin time in summer are 08:00 and 12:00 UTC.
const slots = [
  {
    id: "s1",
    start: Temporal.Instant.from("2026-09-24T12:00:00Z"),
    end: Temporal.Instant.from("2026-09-24T15:00:00Z"),
  },
  {
    id: "s2",
    start: Temporal.Instant.from("2026-09-17T08:00:00Z"),
    end: Temporal.Instant.from("2026-09-17T12:00:00Z"),
  },
  {
    id: "s3",
    start: Temporal.Instant.from("2026-09-24T07:00:00Z"),
    end: Temporal.Instant.from("2026-09-24T09:00:00Z"),
  },
];

// The answers per slot, by slot id. Without any, nobody has answered.
function answering(responses: Record<string, SlotResponse[]> = {}) {
  vi.mocked(readAvailability).mockResolvedValue({
    minDurationMinutes: null,
    slots: slots.map((slot) => toAnsweredSlot(slot, responses[slot.id] ?? [])),
  });
}

const yes = (participantId: string, name: string, slot = slots[0]!): SlotResponse => ({
  participantId,
  name,
  available: true,
  windows: [{ start: slot.start, end: slot.end }],
});
const no = (participantId: string, name: string): SlotResponse => ({
  participantId,
  name,
  available: false,
  windows: [],
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(judge);
  vi.mocked(listGuests).mockResolvedValue([]);
  vi.mocked(listAppointmentAbsences).mockResolvedValue([]);
  answering();
});

const openAppointment = (responseDeadline?: string | null) => ({
  id: "a1",
  status: "open" as const,
  universalToken: "tok1",
  aktenzeichen: "574 C 65412/26",
  responseDeadline: responseDeadline
    ? Temporal.PlainDate.from(responseDeadline)
    : (responseDeadline as null | undefined),
  slots,
});

describe("overview detail route", () => {
  it("requires the richter role", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(forbidden);

    await expect(loader({ request: request(), params })).rejects.toBe(forbidden);
    expect(getAppointment).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown appointment or one of another user", async () => {
    vi.mocked(getAppointment).mockResolvedValue(undefined);

    await expect(loader({ request: request(), params })).rejects.toMatchObject({
      init: { status: 404 },
    });
    expect(getAppointment).toHaveBeenCalledWith({ db: true }, "1", "a1");
  });

  it("answers 404 for an open appointment without a survey token", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "open",
      universalToken: null,
      aktenzeichen: "574 C 65412/26",
      slots,
    });

    await expect(loader({ request: request(), params })).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("returns the windows and the survey link of an open appointment", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "open",
      universalToken: "tok1",
      aktenzeichen: "574 C 65412/26",
      slots,
    });

    const result = await loader({ request: request(), params });

    expect(result).toMatchObject({
      state: "open",
      aktenzeichen: "574 C 65412/26",
      surveyUrl: "http://localhost:3000/verhandlungstermin-finder/anfrage/tok1",
    });
    expect(result.windows).toHaveLength(3);
  });

  describe("Rückmeldedatum", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      ["the day before the deadline", "2026-11-29T12:00:00+01:00", false],
      ["23:59 Berlin time on the deadline day", "2026-11-30T23:59:59+01:00", false],
      ["00:00 Berlin time on the day after", "2026-12-01T00:00:00+01:00", true],
      ["a week after", "2026-12-07T12:00:00+01:00", true],
      // 23:30 UTC on 30 November is 00:30 on 1 December in Berlin.
      [
        "shortly after midnight in Berlin, still the deadline day in UTC",
        "2026-11-30T23:30:00Z",
        true,
      ],
    ])("says whether it is reached at %s", async (_name, at, reached) => {
      vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
      vi.setSystemTime(new Date(at));
      vi.mocked(getAppointment).mockResolvedValue(openAppointment("2026-11-30"));

      expect(await loader({ request: request(), params })).toMatchObject({
        state: "open",
        responseDeadline: "2026-11-30",
        progress: reached ? "deadlineReached" : "noAnswers",
      });
    });

    it.each([null, undefined])("is never reached without one (%s)", async (none) => {
      vi.mocked(getAppointment).mockResolvedValue(openAppointment(none));

      expect(await loader({ request: request(), params })).toMatchObject({
        responseDeadline: null,
        progress: "noAnswers",
      });
    });
  });

  it("marks a confirmed appointment as past once its slot is over and returns the windows", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "confirmed",
      aktenzeichen: "574 C 65412/26",
      slots,
      // 13:30 Berlin time in August is 11:30 UTC; Monday 3 August 2020.
      confirmedSlot: {
        start: Temporal.Instant.from("2020-08-03T11:30:00Z"),
        end: Temporal.Instant.from("2020-08-03T12:30:00Z"),
      },
    });

    const result = await loader({ request: request(), params });

    expect(result).toMatchObject({
      state: "confirmed",
      past: true,
      badge: { type: "custom-grey" },
      termin: expect.stringMatching(/^\p{L}+, 3\. August 2020 um 13:30$/u),
    });
    expect(result.windows).toHaveLength(3);
  });

  it("answers 404 for a confirmed appointment without a confirmed slot", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "confirmed",
      aktenzeichen: "A 1",
      slots,
      confirmedSlot: null,
    });

    await expect(loader({ request: request(), params })).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("returns the date and the status badge of a confirmed appointment", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "confirmed",
      aktenzeichen: "574 C 65412/26",
      slots,
      // 15:30 Berlin time in November is 14:30 UTC; Monday 9 November 2099.
      confirmedSlot: {
        start: Temporal.Instant.from("2099-11-09T14:30:00Z"),
        end: Temporal.Instant.from("2099-11-09T15:30:00Z"),
      },
    });

    const result = await loader({ request: request(), params });

    expect(result).toMatchObject({
      state: "confirmed",
      past: false,
      aktenzeichen: "574 C 65412/26",
      badge: { type: "success" },
    });
    expect(result).toMatchObject({
      termin: expect.stringMatching(/^\p{L}+, 9\. November 2099 um 15:30$/u),
    });
  });

  it("sends a draft back to its review", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "draft",
      aktenzeichen: "A 1",
      slots: [],
    });

    const thrown = await callLoader(loader, { request: request(), params });

    expect(thrown).toMatchObject({ thrown: true, status: 302, location: "/overview/a1/confirm" });
  });

  it("returns the Aktenzeichen and one row per window for an open appointment", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "open",
      universalToken: "tok1",
      aktenzeichen: "574 C 65412/26",
      slots,
    });

    const result = await loader({ request: request(), params });

    expect(result).toMatchObject({ state: "open", aktenzeichen: "574 C 65412/26" });
    expect(result.windows).toEqual([
      {
        key: "s2",
        date: "Donnerstag, 17. September 2026",
        time: "10:00 bis 14:00",
        href: "/overview/a1/zeitfenster/s2/rueckmeldungen",
      },
      {
        key: "s3",
        date: "Donnerstag, 24. September 2026",
        time: "09:00 bis 11:00",
        href: "/overview/a1/zeitfenster/s3/rueckmeldungen",
      },
      {
        key: "s1",
        date: "Donnerstag, 24. September 2026",
        time: "14:00 bis 17:00",
        href: "/overview/a1/zeitfenster/s1/rueckmeldungen",
      },
    ]);
  });
});

describe("people and their answers", () => {
  const listed: Guest[] = [
    { id: "p1", email: "person.a@example.com", safeId: null, name: "Person A", invitations: [] },
    { id: "p2", email: null, safeId: SAFE_ID, name: null, invitations: [] },
    { id: "p3", email: "guest.c@example.com", safeId: null, name: null, invitations: [] },
  ];

  beforeEach(() => {
    vi.mocked(listGuests).mockResolvedValue(listed);
    vi.mocked(getAppointment).mockResolvedValue(openAppointment());
  });

  it("says what each person shared, and lists who answered behind the general link last", async () => {
    answering({ s1: [yes("p1", "Person A"), no("p2", SAFE_ID), yes("u1", "Person D")] });
    vi.mocked(listAppointmentAbsences).mockResolvedValue([
      { participantId: "p1", name: "Person A", absences: [] },
    ]);

    const result = await loader({ request: request(), params });

    expect(readAvailability).toHaveBeenCalledWith({ db: true }, "a1");
    expect(listAppointmentAbsences).toHaveBeenCalledWith({ db: true }, "a1");
    expect(
      result.people.map(({ id, shared, href, viaGeneralLink }) => [
        id,
        shared,
        href,
        viaGeneralLink,
      ]),
    ).toEqual([
      [
        "p1",
        "Verfügbarkeiten, Abwesenheiten",
        "/overview/a1/verfahrensbeteiligte/p1/angaben",
        false,
      ],
      ["p2", "Keine Angaben geteilt", "/overview/a1/verfahrensbeteiligte/p2/angaben", false],
      ["p3", "Keine Rückmeldung", "/overview/a1/verfahrensbeteiligte/p3/angaben", false],
      ["u1", "Verfügbarkeiten", "/overview/a1/verfahrensbeteiligte/u1/angaben", true],
    ]);
    expect(result).toMatchObject({ progress: "waiting" });
  });

  it("knows when everyone listed has answered, also past the Rückmeldedatum", async () => {
    vi.mocked(getAppointment).mockResolvedValue(openAppointment("2000-01-03"));
    answering({ s1: [yes("p1", "Person A"), no("p2", SAFE_ID)], s2: [no("p3", "guest.c")] });

    expect(await loader({ request: request(), params })).toMatchObject({ progress: "allShared" });
  });

  it("does not wait for people behind the general link alone", async () => {
    vi.mocked(listGuests).mockResolvedValue([]);
    answering({ s1: [yes("u1", "Person D")] });

    expect(await loader({ request: request(), params })).toMatchObject({ progress: "waiting" });
  });

  it("shows the table with what each shared, and arrows to their pages", async () => {
    answering({ s1: [yes("p1", "Person A"), no("p2", SAFE_ID), yes("u1", "Person D")] });
    renderDetail();

    const table = await screen.findByRole("table", { name: "Verfahrensbeteiligte" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["SAFE-ID / E-Mail-Adresse", "Name", "Geteilte Angaben", "Aktionen"]);
    const row = (text: string) =>
      within(table)
        .getAllByRole("row")
        .find((candidate) => candidate.textContent?.includes(text))!;
    expect(row("Person A")).toHaveTextContent("Verfügbarkeiten");
    expect(row(SAFE_ID)).toHaveTextContent("Keine Angaben geteilt");
    expect(row("guest.c@example.com")).toHaveTextContent("Keine Rückmeldung");
    expect(row("Person D")).toHaveTextContent("Allgemeiner Link");
    expect(screen.getByRole("link", { name: "Angaben von Person A ansehen" })).toHaveAttribute(
      "href",
      "/overview/a1/verfahrensbeteiligte/p1/angaben",
    );
    expect(
      screen.getByRole("link", { name: "Angaben von guest.c@example.com ansehen" }),
    ).toHaveAttribute("href", "/overview/a1/verfahrensbeteiligte/p3/angaben");
    // The Abwesenheiten are on the page of the person, not in a section of their own.
    expect(screen.queryByRole("heading", { name: "Abwesenheiten" })).toBeNull();
  });
});

function renderDetailWithUnmount() {
  const Stub = createRoutesStub([
    { path: "/overview/:appointmentId", Component: OverviewDetail, loader },
  ]);
  return render(<Stub initialEntries={["/overview/a1"]} />);
}

function renderDetail() {
  renderDetailWithUnmount();
}

// What the page shows per state. E2E (overview.spec.ts) covers the headings, the time windows, the
// back link and the survey link; these tests cover what each state adds on top.
describe("OverviewDetail", () => {
  const past = {
    id: "a1",
    status: "confirmed" as const,
    aktenzeichen: "574 C 65412/26",
    slots,
    confirmedSlot: {
      start: Temporal.Instant.from("2020-08-03T11:30:00Z"),
      end: Temporal.Instant.from("2020-08-03T12:30:00Z"),
    },
  };
  const confirmed = {
    ...past,
    confirmedSlot: {
      start: Temporal.Instant.from("2099-11-09T14:30:00Z"),
      end: Temporal.Instant.from("2099-11-09T15:30:00Z"),
    },
  };
  const open = {
    id: "a1",
    status: "open" as const,
    universalToken: "tok1",
    aktenzeichen: "574 C 65412/26",
    courtCode: "B2402",
    slots,
  };

  it.each([
    ["a past appointment", past, ".result-banner--default"],
    ["a confirmed appointment", confirmed, ".kern-alert--success"],
    ["an open appointment", open, ".kern-alert--info"],
  ])(
    "shows %s in its banner, without offering a new Terminanfrage",
    async (_name, appointment, banner) => {
      vi.mocked(getAppointment).mockResolvedValue(appointment);

      renderDetail();

      const heading = await screen.findByRole("heading", { level: 1 });
      expect(document.querySelector(banner)).toContainElement(heading);
      expect(screen.queryByRole("link", { name: "Terminanfrage erstellen" })).toBeNull();
    },
  );

  it("asks an open appointment without answers to pass on the link, in the banner", async () => {
    vi.mocked(getAppointment).mockResolvedValue(open);

    renderDetail();

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Es haben noch keine Verfahrensbeteiligten ihre Verfügbarkeiten angegeben.",
    });
    const banner = document.querySelector(".kern-alert--info")!;
    expect(banner).toContainElement(heading);
    expect(
      within(banner as HTMLElement).getByRole("link", { name: "Zeitfenster überprüfen" }),
    ).toHaveAttribute("href", "/overview/a1/select");
    expect(
      within(banner as HTMLElement).getByRole("button", {
        name: "Link zur Terminanfrage kopieren",
      }),
    ).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Link zur Terminanfrage kopieren" })).toHaveLength(
      1,
    );
    expect(screen.getByText("Amtsgericht Biberach an der Riß", { selector: "dd" })).toBeVisible();
  });

  it("tells an open appointment that everyone shared, in a warning, with the link below", async () => {
    vi.mocked(listGuests).mockResolvedValue([
      { id: "p1", email: "person.a@example.com", safeId: null, name: "Person A", invitations: [] },
    ]);
    answering({ s1: [yes("p1", "Person A")] });
    vi.mocked(getAppointment).mockResolvedValue(open);

    renderDetail();

    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "Alle erwähnten Verfahrensbeteiligten haben ihre Verfügbarkeiten geteilt.",
    });
    const banner = document.querySelector(".kern-alert--warning")!;
    expect(banner).toContainElement(heading);
    expect(
      screen.getByText(
        "Wählen Sie jetzt einen Termin aus, um die blockierten Zeitfenster für alle wieder freizugeben.",
      ),
    ).toBeVisible();
    expect(
      within(banner as HTMLElement).getByRole("link", { name: "Zeitfenster überprüfen" }),
    ).toHaveAttribute("href", "/overview/a1/select");
    expect(
      within(banner as HTMLElement).queryByRole("button", {
        name: "Link zur Terminanfrage kopieren",
      }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Link zur Terminanfrage kopieren" })).toBeVisible();
  });

  it("names the confirmed Termin in a sentence, with „dem“ before the date, and in the facts", async () => {
    vi.mocked(getAppointment).mockResolvedValue(confirmed);

    renderDetail();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Der Termin ist am Montag, dem 9. November 2099 um 15:30.",
      }),
    ).toBeVisible();
    expect(screen.getByText("Termin am", { selector: "dt" })).toBeVisible();
    expect(screen.getByText("Montag, 9. November 2099 um 15:30", { selector: "dd" })).toBeVisible();
  });

  it("lists the time windows in a table, one row per window, with an arrow to each", async () => {
    vi.mocked(getAppointment).mockResolvedValue(open);

    renderDetail();

    const table = await screen.findByRole("table", { name: "Zeitfenster" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(
      rows.map((row) =>
        within(row)
          .getAllByRole("cell")
          .slice(0, 2)
          .map((cell) => cell.textContent),
      ),
    ).toEqual([
      ["Donnerstag, 17. September 2026", "10:00 bis 14:00"],
      ["Donnerstag, 24. September 2026", "09:00 bis 11:00"],
      ["Donnerstag, 24. September 2026", "14:00 bis 17:00"],
    ]);
    expect(
      within(table).getByRole("link", {
        name: "Zeitfenster Donnerstag, 17. September 2026, 10:00 bis 14:00 ansehen",
      }),
    ).toHaveAttribute("href", "/overview/a1/zeitfenster/s2/rueckmeldungen");
  });

  it.each([
    ["an open appointment", open, "Terminblocker im Kalender speichern"],
    ["a confirmed appointment", confirmed, "Termin im Kalender speichern"],
  ])(
    "shows the calendar teaser of %s open after the time windows, ready to fold away",
    async (_name, appointment, title) => {
      vi.mocked(getAppointment).mockResolvedValue(appointment);

      renderDetail();

      const teaser = (await screen.findByRole("heading", { level: 2, name: title })).closest(
        "details",
      )!;
      expect(teaser).toHaveAttribute("open");
      const windows = screen.getByRole("heading", { level: 2, name: "Zeitfenster" });
      expect(windows.compareDocumentPosition(teaser)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(
        within(teaser).getByRole("link", { name: "Termindatei herunterladen" }),
      ).toHaveAttribute("href", "/overview/a1/terminanfrage.ics");
      expect(within(teaser).getByRole("link", { name: "Kalender abonnieren" })).toHaveAttribute(
        "href",
        "/kalender-abonnieren",
      );
    },
  );

  // A draft never gets here: the loader sends it to its review.
  it.each([
    ["an open appointment", open],
    ["a confirmed appointment", confirmed],
    ["a past appointment", past],
  ])(
    "offers the Zusammenfassung of %s as a PDF after the time windows",
    async (_name, appointment) => {
      vi.mocked(getAppointment).mockResolvedValue(appointment);

      renderDetail();

      const link = await screen.findByRole("link", {
        name: "Zusammenfassung als PDF herunterladen",
      });
      expect(link).toHaveAttribute("href", "/overview/a1/zusammenfassung.pdf");
      expect(link).toHaveAttribute("download");
      const windows = screen.getByRole("heading", { level: 2, name: "Zeitfenster" });
      expect(windows.compareDocumentPosition(link)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    },
  );

  it("offers no calendar file for a past appointment", async () => {
    vi.mocked(getAppointment).mockResolvedValue(past);

    renderDetail();

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("heading", { name: /im Kalender speichern/ })).toBeNull();
  });

  describe("Rückmeldedatum", () => {
    const REACHED = "Das Rückmeldedatum liegt in der Vergangenheit.";
    const NO_ANSWERS = "Es haben noch keine Verfahrensbeteiligten ihre Verfügbarkeiten angegeben.";
    const ACTIVE =
      "Die Terminanfrage ist aktiv und die Verfahrensbeteiligten können ihre Verfügbarkeiten teilen.";

    afterEach(() => {
      vi.useRealTimers();
    });

    it("shows when the guests are asked to answer by", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        ...open,
        responseDeadline: Temporal.PlainDate.from("2026-11-30"),
      });
      vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
      vi.setSystemTime(new Date("2026-11-20T12:00:00+01:00"));

      renderDetail();

      expect(
        await screen.findByText("Rückmeldung spätestens am", { selector: "dt" }),
      ).toBeVisible();
      expect(
        screen.getByText("Montag, 30. November 2026, 23:59 Uhr", { selector: "dd" }),
      ).toBeVisible();
    });

    it("warns once the Rückmeldedatum is reached and links to the check of the time slots", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        ...open,
        responseDeadline: Temporal.PlainDate.from("2026-11-30"),
      });
      vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
      vi.setSystemTime(new Date("2026-12-01T09:00:00+01:00"));

      renderDetail();

      const heading = await screen.findByRole("heading", { level: 1, name: REACHED });
      expect(document.querySelector(".kern-alert--warning")).toContainElement(heading);
      expect(
        screen.getByText(
          "Es ist unwahrscheinlich, dass Verfahrensbeteiligte jetzt noch ihre Verfügbarkeiten angeben.",
        ),
      ).toBeVisible();
      expect(screen.getByRole("link", { name: "Zeitfenster überprüfen" })).toHaveAttribute(
        "href",
        "/overview/a1/select",
      );
      expect(screen.queryByRole("heading", { name: NO_ANSWERS })).not.toBeInTheDocument();
    });

    it("shows the usual banner until the Rückmeldedatum is over", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        ...open,
        responseDeadline: Temporal.PlainDate.from("2026-11-30"),
      });
      answering({ s1: [yes("u1", "Person D")] });
      vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
      vi.setSystemTime(new Date("2026-11-30T23:59:00+01:00"));

      renderDetail();

      const heading = await screen.findByRole("heading", { level: 1, name: ACTIVE });
      expect(document.querySelector(".kern-alert--info")).toContainElement(heading);
      expect(screen.getByRole("link", { name: "Zeitfenster überprüfen" })).toBeVisible();
      expect(screen.queryByRole("heading", { name: REACHED })).not.toBeInTheDocument();
    });

    it("shows neither a date nor a warning for a Terminanfrage without one", async () => {
      vi.mocked(getAppointment).mockResolvedValue(open);

      renderDetail();

      expect(await screen.findByRole("heading", { level: 1, name: NO_ANSWERS })).toBeVisible();
      expect(screen.queryByText("Rückmeldung spätestens am")).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: REACHED })).not.toBeInTheDocument();
    });

    it("shows the date of a confirmed appointment", async () => {
      for (const appointment of [confirmed]) {
        vi.mocked(getAppointment).mockResolvedValue({
          ...appointment,
          responseDeadline: Temporal.PlainDate.from("2026-11-30"),
        });
        const { unmount } = renderDetailWithUnmount();

        expect(
          await screen.findByText("Montag, 30. November 2026, 23:59 Uhr", { selector: "dd" }),
        ).toBeVisible();
        unmount();
      }
    });
  });
});

// 10:15 Berlin time in November is 09:15 UTC; Friday 20 November 2026. Newest first.
const guests: Guest[] = [
  {
    id: "p1",
    email: "person.a@example.com",
    safeId: null,
    name: "Person A",
    invitations: [
      { channel: "manual", at: Temporal.Instant.from("2026-11-20T09:15:00Z"), status: "sent" },
      { channel: "email", at: Temporal.Instant.from("2026-11-19T07:00:00Z"), status: "sent" },
    ],
  },
  { id: "p2", email: null, safeId: SAFE_ID, name: null, invitations: [] },
];

// The SAFE-ID of an ERV invitation that was just handed over, one the ERV did not deliver and one
// that got no reply in time.
const ervGuest = (status: "pending" | "sent" | "failed", at: Temporal.Instant): Guest => ({
  id: "p3",
  email: null,
  safeId: SAFE_ID,
  name: "Person C",
  invitations: [{ channel: "erv", at, status }],
});

const invitee: Invitee = {
  id: "p1",
  name: "Person A",
  email: "person.a@example.com",
  safeId: SAFE_ID,
  token: "tok-p1",
  aktenzeichen: "574 C 65412/26",
  courtCode: "B2402",
  responseDeadline: Temporal.PlainDate.from("2026-09-10"),
  slots,
};

const resend = (intent: string) =>
  action({
    request: new Request("http://localhost:3000/overview/a1", {
      method: "POST",
      body: new URLSearchParams({ intent }),
    }),
    params,
  });

const openWith = () =>
  vi.mocked(getAppointment).mockResolvedValue({
    id: "a1",
    status: "open",
    universalToken: "tok1",
    aktenzeichen: "574 C 65412/26",
    slots,
  });

describe("guest invitations", () => {
  beforeEach(() => {
    vi.mocked(findInvitee).mockResolvedValue(invitee);
    vi.mocked(recordInvitation).mockResolvedValue(true);
    vi.mocked(sendInvitationEmail).mockResolvedValue(true);
    vi.mocked(sendErvInvitation).mockResolvedValue(true);
  });

  it("words every invitation of the guests with its time", async () => {
    vi.mocked(listGuests).mockResolvedValue(guests);

    const result = await loadGuestRows("1", "a1", Temporal.Now.instant());

    expect(listGuests).toHaveBeenCalledWith({ db: true }, "1", "a1");
    expect(result).toEqual([
      {
        id: "p1",
        email: "person.a@example.com",
        safeId: null,
        name: "Person A",
        ervPdf: null,
        failed: false,
        invitations: [
          {
            label: "Manuell eingeladen",
            state: "sent",
            at: expect.stringMatching(/^\p{L}+, 20\. November 2026 um 10:15$/u),
          },
          {
            label: "Per E-Mail eingeladen",
            state: "sent",
            at: expect.stringMatching(/^\p{L}+, 19\. November 2026 um 08:00$/u),
          },
        ],
      },
      {
        id: "p2",
        email: null,
        safeId: SAFE_ID,
        name: null,
        ervPdf: "/overview/a1/verfahrensbeteiligte/p2/erv.pdf",
        failed: false,
        invitations: [],
      },
    ]);
  });

  it("offers to send again only the newest failed invitation of a channel of an open survey", async () => {
    const at = Temporal.Now.instant();
    vi.mocked(listGuests).mockResolvedValue([
      {
        id: "p1",
        email: "person.a@example.com",
        safeId: SAFE_ID,
        name: "Person A",
        invitations: [
          { channel: "email", at, status: "failed" },
          { channel: "erv", at, status: "failed" },
          { channel: "email", at, status: "failed" },
        ],
      },
      {
        id: "p2",
        email: "person.b@example.com",
        safeId: null,
        name: "Person B",
        // Sent again successfully: nothing left to send.
        invitations: [
          { channel: "email", at, status: "sent" },
          { channel: "email", at, status: "failed" },
        ],
      },
    ]);

    const result = await loadGuestRows("1", "a1", Temporal.Now.instant(), { canResend: true });

    expect(result.map(({ invitations }) => invitations.map((i) => i.resend))).toEqual([
      ["email", "erv", undefined],
      [undefined, undefined],
    ]);
    expect(result.map(({ failed }) => failed)).toEqual([true, false]);
  });

  it("marks a guest whose invitation did not go out in the table and offers to send it again", async () => {
    vi.mocked(listGuests).mockResolvedValue([
      ervGuest("failed", Temporal.Now.instant()),
      guests[1]!,
    ]);
    openWith();

    const result = await loader({ request: request(), params });

    expect(result.people.map(({ invitation, resend }) => [invitation, resend])).toEqual([
      ["failed", ["erv"]],
      ["none", []],
    ]);
  });

  it("does not offer to send again once the survey is closed", async () => {
    vi.mocked(listGuests).mockResolvedValue([ervGuest("failed", Temporal.Now.instant())]);
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "confirmed",
      aktenzeichen: "574 C 65412/26",
      slots,
      confirmedSlot: { start: slots[0]!.start, end: slots[0]!.end },
    });

    const result = await loader({ request: request(), params });

    expect(result.people[0]).toMatchObject({ invitation: "failed", resend: [] });
  });

  it("requires the richter role", async () => {
    const forbidden = new Response("Forbidden", { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(forbidden);

    await expect(resend("resend-email:p1")).rejects.toBe(forbidden);
    expect(recordInvitation).not.toHaveBeenCalled();
  });

  it.each(["resend-fax:p1", "resend-manual:p1", "invite-email:p1"])(
    "answers 400 for the unknown intent %s",
    async (intent) => {
      await expect(resend(intent)).rejects.toMatchObject({ init: { status: 400 } });
      expect(findInvitee).not.toHaveBeenCalled();
    },
  );

  it("answers 404 for a guest who cannot be invited", async () => {
    // Another user's guest, one of an appointment that is no longer open, or an unknown id.
    vi.mocked(findInvitee).mockResolvedValue(undefined);

    await expect(resend("resend-email:p9")).rejects.toMatchObject({ init: { status: 404 } });
    expect(findInvitee).toHaveBeenCalledWith({ db: true }, "1", "a1", "p9");
    expect(recordInvitation).not.toHaveBeenCalled();
  });

  it("mails the personal link again, records it and shows the page again", async () => {
    const response = await callAction(resend, "resend-email:p1");

    expect(sendInvitationEmail).toHaveBeenCalledWith({
      to: "person.a@example.com",
      messageId: expect.stringMatching(UUID),
      token: "tok-p1",
      actorId: "1",
      appointmentId: "a1",
      participantId: "p1",
      aktenzeichen: "574 C 65412/26",
      court: "Amtsgericht Biberach an der Riß",
      responseDeadline: Temporal.PlainDate.from("2026-09-10"),
      slots,
    });
    const { messageId } = vi.mocked(sendInvitationEmail).mock.calls[0]![0];
    expect(recordInvitation).toHaveBeenCalledWith({ db: true }, "1", "a1", "p1", {
      channel: "email",
      sent: true,
      messageId,
    });
    expect(response).toMatchObject({
      thrown: false,
      status: 302,
      location: "/overview/a1#verfahrensbeteiligte",
    });
  });

  it("records an e-mail that could not be sent as failed and says so", async () => {
    vi.mocked(sendInvitationEmail).mockResolvedValue(false);

    const result = await callAction(resend, "resend-email:p1");

    expect(result).toMatchObject({ thrown: false, status: 502, data: { notSent: "Person A" } });
    expect(recordInvitation).toHaveBeenCalledWith({ db: true }, "1", "a1", "p1", {
      channel: "email",
      sent: false,
      messageId: expect.stringMatching(UUID),
    });
  });

  it("answers 400 for an e-mail of a guest without an address", async () => {
    vi.mocked(findInvitee).mockResolvedValue({ ...invitee, email: null });

    await expect(resend("resend-email:p1")).rejects.toMatchObject({ init: { status: 400 } });
    expect(sendInvitationEmail).not.toHaveBeenCalled();
    expect(recordInvitation).not.toHaveBeenCalled();
  });

  it("records an ERV invitation as pending, then hands it to the ERV without waiting", async () => {
    const response = await callAction(resend, "resend-erv:p1");

    expect(recordInvitation).toHaveBeenCalledWith({ db: true }, "1", "a1", "p1", {
      channel: "erv",
      correlationId: expect.stringMatching(UUID),
    });
    const [, , , , recorded] = vi.mocked(recordInvitation).mock.calls[0]!;
    expect(sendErvInvitation).toHaveBeenCalledWith({
      appointmentId: "a1",
      participantId: "p1",
      safeId: SAFE_ID,
      name: "Person A",
      aktenzeichen: "574 C 65412/26",
      court: "Amtsgericht Biberach an der Riß",
      responseDeadline: Temporal.PlainDate.from("2026-09-10"),
      slots,
      token: "tok-p1",
      correlationId: (recorded as { correlationId: string }).correlationId,
      now: expect.any(Temporal.Instant),
    });
    // Recorded first, so a fast reply finds the invitation.
    expect(vi.mocked(recordInvitation).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(sendErvInvitation).mock.invocationCallOrder[0]!,
    );
    expect(settleErvInvitation).not.toHaveBeenCalled();
    expect(response).toMatchObject({ status: 302, location: "/overview/a1#verfahrensbeteiligte" });
  });

  it("gives the ERV no name when the judge gave the guest none", async () => {
    vi.mocked(findInvitee).mockResolvedValue({ ...invitee, name: SAFE_ID });

    await callAction(resend, "resend-erv:p1");

    expect(sendErvInvitation).toHaveBeenCalledWith(expect.objectContaining({ name: null }));
  });

  it("marks an ERV invitation as failed and says so when it could not be handed over", async () => {
    vi.mocked(sendErvInvitation).mockResolvedValue(false);

    const result = await callAction(resend, "resend-erv:p1");

    const [, , , , recorded] = vi.mocked(recordInvitation).mock.calls[0]!;
    expect(settleErvInvitation).toHaveBeenCalledWith(
      { db: true },
      (recorded as { correlationId: string }).correlationId,
      { status: "failed", failure: "not handed over" },
      { shown: true },
    );
    expect(result).toMatchObject({ thrown: false, status: 502, data: { notSent: "Person A" } });
  });

  it("answers 404 and hands nothing over when the appointment closed before recording", async () => {
    vi.mocked(recordInvitation).mockResolvedValue(false);

    await expect(resend("resend-erv:p1")).rejects.toMatchObject({ init: { status: 404 } });
    expect(sendErvInvitation).not.toHaveBeenCalled();
  });

  it("answers 400 for an ERV invitation of a guest without a SAFE-ID", async () => {
    vi.mocked(findInvitee).mockResolvedValue({ ...invitee, safeId: null });

    await expect(resend("resend-erv:p1")).rejects.toMatchObject({ init: { status: 400 } });
    expect(sendErvInvitation).not.toHaveBeenCalled();
  });

  it.each([
    ["pending", 0, "Per ERV: wird gesendet", "pending"],
    ["sent", 0, "Per ERV eingeladen", "sent"],
    ["failed", 0, "Per ERV: nicht zugestellt", "failed"],
    // Still pending after the ERV's reply timeout: no reply came.
    ["pending", ERV_REPLY_TIMEOUT_MS + 1, "Per ERV: nicht zugestellt", "failed"],
  ] as const)(
    "shows an ERV invitation that is %s after %d ms as %s",
    async (status, age, label, state) => {
      vi.mocked(listGuests).mockResolvedValue([
        ervGuest(status, Temporal.Now.instant().subtract({ milliseconds: age })),
      ]);

      const [result] = await loadGuestRows("1", "a1", Temporal.Now.instant(), { canResend: true });

      expect(result!.invitations).toEqual([
        { label, state, at: expect.any(String), ...(state === "failed" && { resend: "erv" }) },
      ]);
    },
  );

  it("says when there are no guests", async () => {
    openWith();
    renderDetail();

    expect(
      await screen.findByText("Sie haben keine Verfahrensbeteiligten angegeben."),
    ).toBeVisible();
    expect(screen.queryByRole("table", { name: "Verfahrensbeteiligte" })).toBeNull();
  });

  it("offers no buttons to invite or to mark as invited, and says who was not invited", async () => {
    vi.mocked(listGuests).mockResolvedValue(guests);
    openWith();
    renderDetail();

    const table = await screen.findByRole("table", { name: "Verfahrensbeteiligte" });
    expect(within(table).queryByRole("button")).toBeNull();
    // The invitations in detail and the ERV PDF are on the page of the person.
    expect(within(table).queryByText("Manuell eingeladen")).toBeNull();
    expect(within(table).queryByRole("link", { name: /PDF für ERV/ })).toBeNull();
    const notInvited = within(table)
      .getAllByRole("row")
      .find((row) => row.textContent?.includes(SAFE_ID))!;
    expect(within(notInvited).getByText("Nicht eingeladen")).toBeVisible();
  });

  it("sends a failed invitation again and reports when that fails too", async () => {
    vi.mocked(listGuests).mockResolvedValue([
      {
        id: "p1",
        email: "person.a@example.com",
        safeId: null,
        name: "Person A",
        invitations: [{ channel: "email", at: Temporal.Now.instant(), status: "failed" }],
      },
    ]);
    vi.mocked(sendInvitationEmail).mockResolvedValue(false);
    openWith();
    const Stub = createRoutesStub([
      { path: "/overview/:appointmentId", Component: OverviewDetail, loader, action },
    ]);

    render(<Stub initialEntries={["/overview/a1"]} />);
    expect(await screen.findByText("Einladung nicht gesendet")).toBeVisible();
    const button = screen.getByRole("button", {
      name: "Erneut senden per E-Mail an Person A",
    });
    expect(button).toHaveAttribute("value", "resend-email:p1");
    fireEvent.click(button);

    expect(
      await screen.findByText("Die Einladung an Person A konnte nicht gesendet werden."),
    ).toBeVisible();
    expect(sendInvitationEmail).toHaveBeenCalled();
  });
});
