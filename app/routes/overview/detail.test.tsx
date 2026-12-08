import { fireEvent, render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import { listAppointmentAbsences } from "~/adapters/appointments/absences.server";
import { getAppointment } from "~/adapters/appointments/appointments.server";
import {
  findInvitee,
  listGuests,
  recordInvitation,
  settleErvInvitation,
  type Guest,
  type Invitee,
} from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { ERV_REPLY_TIMEOUT_MS } from "~/core/domain/invitation";
import type { AuthUser } from "~/core/domain/user";
import { sendInvitationEmail } from "~/lib/email/send-invitation-email";
import { sendErvInvitation } from "~/lib/erv/send-erv-invitation";

import OverviewDetail, { action, loader } from "./detail";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/absences.server", () => ({ listAppointmentAbsences: vi.fn() }));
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
  { id: "s1", start: new Date("2026-09-24T12:00:00Z"), end: new Date("2026-09-24T15:00:00Z") },
  { id: "s2", start: new Date("2026-09-17T08:00:00Z"), end: new Date("2026-09-17T12:00:00Z") },
  { id: "s3", start: new Date("2026-09-24T07:00:00Z"), end: new Date("2026-09-24T09:00:00Z") },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue(judge);
  vi.mocked(listGuests).mockResolvedValue([]);
  vi.mocked(listAppointmentAbsences).mockResolvedValue([]);
});

const openAppointment = (responseDeadline?: string | null) => ({
  id: "a1",
  status: "open" as const,
  universalToken: "tok1",
  aktenzeichen: "574 C 65412/26",
  responseDeadline,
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
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(at));
      vi.mocked(getAppointment).mockResolvedValue(openAppointment("2026-11-30"));

      expect(await loader({ request: request(), params })).toMatchObject({
        state: "open",
        responseDeadline: "2026-11-30",
        deadlineReached: reached,
      });
    });

    it.each([null, undefined])("is never reached without one (%s)", async (none) => {
      vi.mocked(getAppointment).mockResolvedValue(openAppointment(none));

      expect(await loader({ request: request(), params })).toMatchObject({
        responseDeadline: null,
        deadlineReached: false,
      });
    });

    it("returns the Rückmeldedatum of confirmed and cancelled appointments without a reached flag", async () => {
      vi.mocked(getAppointment).mockResolvedValue({
        id: "a1",
        status: "cancelled",
        aktenzeichen: "A 1",
        responseDeadline: "2026-11-30",
        slots,
      });

      const result = await loader({ request: request(), params });

      expect(result).toMatchObject({ state: "cancelled", responseDeadline: "2026-11-30" });
      expect(result).not.toHaveProperty("deadlineReached");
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
        start: new Date("2020-08-03T11:30:00Z"),
        end: new Date("2020-08-03T12:30:00Z"),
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
        start: new Date("2099-11-09T14:30:00Z"),
        end: new Date("2099-11-09T15:30:00Z"),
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

  it("returns the Aktenzeichen and one row per window for a cancelled appointment", async () => {
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "cancelled",
      aktenzeichen: "574 C 65412/26",
      slots,
    });

    const result = await loader({ request: request(), params });

    expect(result).toMatchObject({ state: "cancelled", aktenzeichen: "574 C 65412/26" });
    expect(result.windows.map(({ date, time }) => [date, time])).toEqual([
      ["Donnerstag, 17. September 2026", "10:00 bis 14:00"],
      ["Donnerstag, 24. September 2026", "09:00 bis 11:00"],
      ["Donnerstag, 24. September 2026", "14:00 bis 17:00"],
    ]);
  });
});

describe("shared Abwesenheiten", () => {
  const absences = [
    {
      participantId: "p1",
      name: "Person A",
      absences: [
        { id: "x1", start: "2026-12-22", end: "2027-01-10" },
        { id: "x2", start: "2027-02-19", end: "2027-02-19" },
      ],
    },
  ];

  it("returns the Abwesenheiten of the appointment, worded, in every state", async () => {
    vi.mocked(listAppointmentAbsences).mockResolvedValue(absences);
    for (const status of ["open", "cancelled"] as const) {
      vi.mocked(getAppointment).mockResolvedValue({ ...openAppointment(), status });

      const result = await loader({ request: request(), params });

      expect(listAppointmentAbsences).toHaveBeenCalledWith({ db: true }, "a1");
      expect(result.absences).toEqual([
        {
          participantId: "p1",
          name: "Person A",
          absences: ["22. Dezember 2026 bis 10. Januar 2027", "19. Februar 2027"],
        },
      ]);
    }
  });

  it("leaves the section out while nobody shared any", async () => {
    vi.mocked(getAppointment).mockResolvedValue(openAppointment());
    renderDetail();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("heading", { name: "Abwesenheiten" })).toBeNull();
  });

  it("shows the Abwesenheiten each person shared", async () => {
    vi.mocked(getAppointment).mockResolvedValue(openAppointment());
    vi.mocked(listAppointmentAbsences).mockResolvedValue(absences);
    renderDetail();

    const section = (await screen.findByRole("heading", { name: "Abwesenheiten" })).closest(
      "section",
    )!;
    expect(within(section).getByText("Person A", { selector: "dt" })).toBeVisible();
    expect(
      within(section)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["22. Dezember 2026 bis 10. Januar 2027", "19. Februar 2027"]);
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
      start: new Date("2020-08-03T11:30:00Z"),
      end: new Date("2020-08-03T12:30:00Z"),
    },
  };
  const confirmed = {
    ...past,
    confirmedSlot: {
      start: new Date("2099-11-09T14:30:00Z"),
      end: new Date("2099-11-09T15:30:00Z"),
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
  const cancelled = {
    id: "a1",
    status: "cancelled" as const,
    aktenzeichen: "574 C 65412/26",
    slots,
  };

  it.each([
    ["a past appointment", past, ".result-banner--default", false],
    ["a confirmed appointment", confirmed, ".kern-alert--success", false],
    ["an open appointment", open, ".kern-alert--info", false],
    ["a cancelled appointment", cancelled, ".kern-alert--warning", true],
  ])(
    "shows %s in its banner, and offers a new Terminanfrage only when no slot fits",
    async (_name, appointment, banner, offersNew) => {
      vi.mocked(getAppointment).mockResolvedValue(appointment);

      renderDetail();

      const heading = await screen.findByRole("heading", { level: 1 });
      expect(document.querySelector(banner)).toContainElement(heading);
      const create = screen.queryByRole("link", { name: "Terminanfrage erstellen" });
      if (offersNew) expect(create).toHaveAttribute("href", "/overview/new");
      else expect(create).toBeNull();
    },
  );

  it("offers an open appointment the choice of the Termin and, with JavaScript, copying the link", async () => {
    vi.mocked(getAppointment).mockResolvedValue(open);

    renderDetail();

    expect(await screen.findByRole("link", { name: "Termin auswählen" })).toHaveAttribute(
      "href",
      "/overview/a1/select",
    );
    expect(screen.getByRole("button", { name: "Link zur Terminanfrage kopieren" })).toBeVisible();
    expect(screen.getByText("Amtsgericht Biberach an der Riß", { selector: "dd" })).toBeVisible();
  });

  it("names the confirmed Termin in a sentence, with „dem“ before the date", async () => {
    vi.mocked(getAppointment).mockResolvedValue(confirmed);

    renderDetail();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Der Termin ist am Montag, dem 9. November 2099 um 15:30.",
      }),
    ).toBeVisible();
  });

  it("tells a cancelled appointment that no window suits everyone", async () => {
    vi.mocked(getAppointment).mockResolvedValue(cancelled);

    renderDetail();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben.",
      }),
    ).toBeVisible();
  });

  it("lists the time windows in a table, one row per window", async () => {
    vi.mocked(getAppointment).mockResolvedValue(open);

    renderDetail();

    const table = await screen.findByRole("table", { name: "Zeitfenster" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Donnerstag, 17. September 202610:00 bis 14:00",
      "Donnerstag, 24. September 202609:00 bis 11:00",
      "Donnerstag, 24. September 202614:00 bis 17:00",
    ]);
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

  it.each([
    ["a past appointment", past],
    ["a cancelled appointment", cancelled],
  ])("offers no calendar file for %s", async (_name, appointment) => {
    vi.mocked(getAppointment).mockResolvedValue(appointment);

    renderDetail();

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("heading", { name: /im Kalender speichern/ })).toBeNull();
  });

  describe("Rückmeldedatum", () => {
    const REACHED = "Das Rückmeldedatum wurde erreicht.";
    const ACTIVE =
      "Die Terminanfrage ist aktiv und die Verfahrensbeteiligten können ihre Verfügbarkeiten teilen.";

    afterEach(() => {
      vi.useRealTimers();
    });

    it("shows when the guests are asked to answer by", async () => {
      vi.mocked(getAppointment).mockResolvedValue({ ...open, responseDeadline: "2026-11-30" });
      vi.useFakeTimers({ toFake: ["Date"] });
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
      vi.mocked(getAppointment).mockResolvedValue({ ...open, responseDeadline: "2026-11-30" });
      vi.useFakeTimers({ toFake: ["Date"] });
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
      expect(screen.queryByRole("heading", { name: ACTIVE })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Termin auswählen" })).not.toBeInTheDocument();
    });

    it("shows the usual banner until the Rückmeldedatum is over", async () => {
      vi.mocked(getAppointment).mockResolvedValue({ ...open, responseDeadline: "2026-11-30" });
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-30T23:59:00+01:00"));

      renderDetail();

      expect(await screen.findByRole("heading", { level: 1, name: ACTIVE })).toBeVisible();
      expect(screen.getByRole("link", { name: "Termin auswählen" })).toBeVisible();
      expect(screen.queryByRole("heading", { name: REACHED })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Zeitfenster überprüfen" }),
      ).not.toBeInTheDocument();
    });

    it("shows neither a date nor a warning for a Terminanfrage without one", async () => {
      vi.mocked(getAppointment).mockResolvedValue(open);

      renderDetail();

      expect(await screen.findByRole("heading", { level: 1, name: ACTIVE })).toBeVisible();
      expect(screen.queryByText("Rückmeldung spätestens am")).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: REACHED })).not.toBeInTheDocument();
    });

    it("shows the date of a confirmed and a cancelled appointment", async () => {
      for (const appointment of [confirmed, cancelled]) {
        vi.mocked(getAppointment).mockResolvedValue({
          ...appointment,
          responseDeadline: "2026-11-30",
        });
        const { unmount } = renderDetailWithUnmount();

        expect(
          await screen.findByText("Montag, 30. November 2026, 23:59 Uhr", { selector: "dd" }),
        ).toBeVisible();
        unmount();
      }
    });
  });

  it("names a cancelled appointment by its Aktenzeichen, not by a status badge", async () => {
    vi.mocked(getAppointment).mockResolvedValue(cancelled);

    renderDetail();

    expect(await screen.findByText("574 C 65412/26", { selector: "dd" })).toBeVisible();
    expect(screen.queryByText("Kein Zeitfenster passt")).toBeNull();
    // Terminanfragen from before courts existed have none.
    expect(screen.queryByText("Gericht", { selector: "dt" })).toBeNull();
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
      { channel: "manual", at: new Date("2026-11-20T09:15:00Z"), status: "sent" },
      { channel: "email", at: new Date("2026-11-19T07:00:00Z"), status: "sent" },
    ],
  },
  { id: "p2", email: null, safeId: SAFE_ID, name: null, invitations: [] },
];

// The SAFE-ID of an ERV invitation that was just handed over, one the ERV did not deliver and one
// that got no reply in time.
const ervGuest = (status: "pending" | "sent" | "failed", at: Date): Guest => ({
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
  responseDeadline: "2026-09-10",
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

  it("lists the guests with every invitation and its time, in every state", async () => {
    vi.mocked(listGuests).mockResolvedValue(guests);
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "cancelled",
      aktenzeichen: "574 C 65412/26",
      slots,
    });

    const result = await loader({ request: request(), params });

    expect(listGuests).toHaveBeenCalledWith({ db: true }, "1", "a1");
    expect(result.guests).toEqual([
      {
        id: "p1",
        email: "person.a@example.com",
        safeId: null,
        name: "Person A",
        ervPdf: null,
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
        invitations: [],
      },
    ]);
  });

  it("offers to send again only the newest failed invitation of a channel of an open survey", async () => {
    const at = new Date();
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
    openWith();

    const result = await loader({ request: request(), params });

    expect(result.guests.map(({ invitations }) => invitations.map((i) => i.resend))).toEqual([
      ["email", "erv", undefined],
      [undefined, undefined],
    ]);
  });

  it("does not offer to send again once the survey is closed", async () => {
    vi.mocked(listGuests).mockResolvedValue([ervGuest("failed", new Date())]);
    vi.mocked(getAppointment).mockResolvedValue({
      id: "a1",
      status: "cancelled",
      aktenzeichen: "574 C 65412/26",
      slots,
    });

    const result = await loader({ request: request(), params });

    expect(result.guests[0]!.invitations[0]!.resend).toBeUndefined();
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
      token: "tok-p1",
      aktenzeichen: "574 C 65412/26",
      court: "Amtsgericht Biberach an der Riß",
      responseDeadline: "2026-09-10",
      slots,
    });
    expect(recordInvitation).toHaveBeenCalledWith({ db: true }, "1", "a1", "p1", {
      channel: "email",
      sent: true,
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
      responseDeadline: "2026-09-10",
      slots,
      token: "tok-p1",
      correlationId: (recorded as { correlationId: string }).correlationId,
      now: expect.any(Date),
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
      vi.mocked(listGuests).mockResolvedValue([ervGuest(status, new Date(Date.now() - age))]);
      openWith();

      const result = await loader({ request: request(), params });

      expect(result.guests[0]!.invitations).toEqual([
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

  it("offers no buttons to invite or to mark as invited, only the ERV PDF", async () => {
    vi.mocked(listGuests).mockResolvedValue(guests);
    openWith();
    renderDetail();

    const table = await screen.findByRole("table", { name: "Verfahrensbeteiligte" });
    expect(within(table).queryByRole("button")).toBeNull();
    expect(within(table).getByRole("link", { name: `PDF für ERV für ${SAFE_ID}` })).toHaveAttribute(
      "href",
      "/overview/a1/verfahrensbeteiligte/p2/erv.pdf",
    );
  });

  it("sends a failed invitation again and reports when that fails too", async () => {
    vi.mocked(listGuests).mockResolvedValue([
      {
        id: "p1",
        email: "person.a@example.com",
        safeId: null,
        name: "Person A",
        invitations: [{ channel: "email", at: new Date(), status: "failed" }],
      },
    ]);
    vi.mocked(sendInvitationEmail).mockResolvedValue(false);
    openWith();
    const Stub = createRoutesStub([
      { path: "/overview/:appointmentId", Component: OverviewDetail, loader, action },
    ]);

    render(<Stub initialEntries={["/overview/a1"]} />);
    expect(await screen.findByText("Per E-Mail: nicht gesendet")).toBeVisible();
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
