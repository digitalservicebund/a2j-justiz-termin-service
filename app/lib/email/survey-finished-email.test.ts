// @vitest-environment node
import ICAL from "ical.js";
import { describe, expect, it } from "vitest";

import { toAnsweredSlot, type ResponseOverview } from "../../core/domain/availability.ts";
import type { FinishedReason } from "../../core/domain/notification-settings.ts";
import { renderSurveyFinishedEmail } from "./survey-finished-email.ts";

const terminUrl = "http://localhost:3000/verhandlungstermin-finder/overview/a1";
const newTerminUrl = "http://localhost:3000/verhandlungstermin-finder/overview/new";

// 09:00 to 10:30 and 14:00 to 15:00 Berlin time in summer.
const s1 = { start: new Date("2026-09-17T07:00:00Z"), end: new Date("2026-09-17T08:30:00Z") };
const s2 = { start: new Date("2026-09-18T12:00:00Z"), end: new Date("2026-09-18T13:00:00Z") };

// Guest A and Guest B can both attend s1; Guest B ruled out s2.
const overview = (courtCode: string | null = "B2402"): ResponseOverview => ({
  appointmentId: "a1",
  aktenzeichen: "574 C 65412/26",
  courtCode,
  judgeEmail: "judge.a@example.com",
  calendarSequence: 4,
  slots: [
    toAnsweredSlot({ id: "s1", ...s1 }, [
      { participantId: "p1", name: "Guest A", available: true, windows: [s1] },
      { participantId: "p2", name: "Guest B", available: true, windows: [s1] },
    ]),
    toAnsweredSlot({ id: "s2", ...s2 }, [
      { participantId: "p1", name: "Guest A", available: true, windows: [s2] },
      { participantId: "p2", name: "Guest B", available: false, windows: [] },
    ]),
  ],
});

const render = (reason: FinishedReason, courtCode?: string | null) =>
  renderSurveyFinishedEmail({
    reason,
    overview: overview(courtCode),
    terminUrl,
    newTerminUrl,
    organizerEmail: "sender@example.com",
  });

function events(mail: ReturnType<typeof render>) {
  const calendar = mail.attachments.find(({ filename }) => filename === "terminumfrage.ics")!;
  return new ICAL.Component(ICAL.parse(String(calendar.content))).getAllSubcomponents("vevent");
}

describe("renderSurveyFinishedEmail", () => {
  describe("when everyone answered", () => {
    it("names the Aktenzeichen in the subject, as in the design", () => {
      expect(render("all-answered").subject).toBe(
        "Alle Verfahrensbeteiligten haben ihre Verfügbarkeiten angegeben. 574 C 65412/26.",
      );
    });

    it("asks the judge to choose a Termin and links to the windows", () => {
      const { html, text } = render("all-answered");
      for (const body of [html, text]) {
        expect(body).toContain("Alle haben ihre Verfügbarkeiten angegeben.");
        expect(body).toContain(
          "Wählen Sie jetzt einen Termin aus, um die blockierten Zeitfenster wieder freizugeben.",
        );
        expect(body).toContain("Zeitfenster überprüfen");
        expect(body).not.toContain("Neue Terminumfrage starten");
      }
      expect(html).toContain(`href="${terminUrl}"`);
      expect(text).toContain(`Zeitfenster überprüfen:\n${terminUrl}\n`);
    });

    it("keeps the windows that are left tentative in the calendar", () => {
      const [first, second] = events(render("all-answered"));
      expect(first!.getFirstPropertyValue("status")).toBe("TENTATIVE");
      expect(second!.getFirstPropertyValue("status")).toBe("CANCELLED");
      expect(first!.getFirstPropertyValue("sequence")).toBe(4);
    });
  });

  describe("when no window is left", () => {
    it("says so in the subject", () => {
      expect(render("no-window").subject).toBe(
        "Kein Zeitfenster passt allen Verfahrensbeteiligten. 574 C 65412/26.",
      );
    });

    it("links to the Termin and to a new Terminumfrage", () => {
      const { html, text } = render("no-window");
      for (const body of [html, text]) {
        expect(body).toContain("Kein Zeitfenster passt.");
        expect(body).toContain("Termin öffnen");
        expect(body).toContain("Neue Terminumfrage starten");
        expect(body).not.toContain("Alle haben ihre Verfügbarkeiten angegeben.");
      }
      expect(html).toContain(`href="${terminUrl}"`);
      expect(html).toContain(`href="${newTerminUrl}"`);
      expect(text).toContain(`Neue Terminumfrage starten:\n${newTerminUrl}\n`);
    });
  });

  it.each<FinishedReason>(["all-answered", "no-window"])(
    "names the court and the Aktenzeichen (%s)",
    (reason) => {
      const { html, text } = render(reason);
      expect(html).toContain("Amtsgericht Biberach an der Riß");
      expect(html).toContain(">Aktenzeichen<");
      expect(text).toContain(
        "Gericht: Amtsgericht Biberach an der Riß\nAktenzeichen: 574 C 65412/26\n",
      );
      expect(events(render(reason))[0]!.getFirstPropertyValue("location")).toBe(
        "Amtsgericht Biberach an der Riß",
      );
    },
  );

  it("leaves the court out without one", () => {
    const { html, text } = render("all-answered", null);
    expect(html).not.toContain(">Gericht<");
    expect(text).not.toContain("Gericht:");
    expect(text).toContain("Aktenzeichen: 574 C 65412/26");
  });

  it("escapes a hostile Aktenzeichen in the HTML version", () => {
    const mail = renderSurveyFinishedEmail({
      reason: "all-answered",
      overview: { ...overview(), aktenzeichen: '<script>alert("x")</script>' },
      terminUrl,
      newTerminUrl,
      organizerEmail: "sender@example.com",
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.text).toContain('<script>alert("x")</script>');
  });
});
