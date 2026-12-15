// @vitest-environment node
import ICAL from "ical.js";
import { describe, expect, it } from "vitest";

import { renderTerminSelectedEmail } from "./termin-selected-email.ts";

// 15:30 to 17:00 Berlin time in January is 14:30 to 16:00 UTC; Thursday 21 January 2027.
const email = {
  aktenzeichen: "574 C 65412/26",
  court: "Court X",
  termin: {
    start: Temporal.Instant.from("2027-01-21T14:30:00Z"),
    end: Temporal.Instant.from("2027-01-21T16:00:00Z"),
  },
  appointmentId: "a1",
  participantId: "p1",
};

const calendarOf = (mail: ReturnType<typeof renderTerminSelectedEmail>) =>
  mail.attachments.find(({ filename }) => filename === "termin.ics");

describe("renderTerminSelectedEmail", () => {
  it("names the court and the Aktenzeichen in the subject", () => {
    expect(renderTerminSelectedEmail(email).subject).toBe(
      "Court X hat einen Termin ausgewählt. 574 C 65412/26.",
    );
  });

  it("speaks of the court without its name when the Terminanfrage has none", () => {
    const mail = renderTerminSelectedEmail({ ...email, court: null });

    expect(mail.subject).toBe("Das Gericht hat einen Termin ausgewählt. 574 C 65412/26.");
    for (const body of [mail.html, mail.text]) {
      expect(body).not.toContain("Gericht:");
      expect(body).not.toContain(">Gericht<");
    }
  });

  it("announces the Termin and asks to keep it free, also in the preheader", () => {
    const { html, text } = renderTerminSelectedEmail(email);

    for (const body of [html, text]) {
      expect(body).toContain("Court X hat einen Termin ausgewählt.");
      expect(body).toContain("Halten Sie sich den Termin unverbindlich bis zur Ladung frei.");
      expect(body).toContain(
        "Im Anhang dieser E-Mail finden Sie die Kalenderdatei, um den Termin direkt in Ihren Kalender zu übernehmen.",
      );
    }
    // The preheader: hidden text that the inbox shows next to the subject.
    expect(html).toMatch(/display:none;[^>]*>\s*Halten Sie sich den Termin unverbindlich/);
  });

  it("lists court, Aktenzeichen and the Termin in Berlin time", () => {
    const { html, text } = renderTerminSelectedEmail(email);

    expect(text).toContain("Gericht: Court X");
    expect(text).toContain("Aktenzeichen: 574 C 65412/26");
    expect(text).toContain("Termin: Donnerstag, 21. Januar 2027 um 15:30");
    for (const label of ["Gericht", "Aktenzeichen", "Termin"]) {
      expect(html).toMatch(new RegExp(`>\\s*${label}\\s*</p>`));
    }
    expect(html).toContain("Donnerstag, 21. Januar 2027 um 15:30");
  });

  it("has no link into the app", () => {
    const { html, text } = renderTerminSelectedEmail(email);

    expect(html).not.toContain("Termindetails öffnen");
    expect(text).not.toContain("/anfrage/");
    expect(text).not.toContain("/overview/");
    expect(html).not.toContain("verhandlungstermin-finder/");
  });

  it("escapes the court and the Aktenzeichen", () => {
    const { html } = renderTerminSelectedEmail({ ...email, aktenzeichen: "<b>1</b>" });

    expect(html).not.toContain("<b>1</b>");
    expect(html).toContain("&lt;b&gt;1&lt;/b&gt;");
  });

  it("attaches the Termin as a confirmed event, without links", () => {
    const calendar = calendarOf(renderTerminSelectedEmail(email));

    expect(calendar).toMatchObject({
      filename: "termin.ics",
      contentType: "text/calendar; charset=utf-8; method=PUBLISH",
    });
    const content = String(calendar!.content);
    const [event] = new ICAL.Component(ICAL.parse(content)).getAllSubcomponents("vevent");
    const parsed = new ICAL.Event(event);
    expect(parsed.startDate.toJSDate().getTime()).toEqual(email.termin.start.epochMilliseconds);
    expect(parsed.endDate.toJSDate().getTime()).toEqual(email.termin.end.epochMilliseconds);
    expect(parsed.uid).toBe("termin-a1-p1");
    expect(event!.getFirstPropertyValue("status")).toBe("CONFIRMED");
    expect(content).not.toContain("http");
  });
});
