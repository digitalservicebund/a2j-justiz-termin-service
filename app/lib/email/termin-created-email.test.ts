// @vitest-environment node
import { describe, expect, it } from "vitest";

import { renderTerminCreatedEmail } from "./termin-created-email.ts";

const terminUrl = "http://localhost:3000/overview/a1";
const email = {
  aktenzeichen: "574 C 65412/26",
  court: "Court X",
  terminUrl,
  sequence: 1,
  organizerEmail: "sender@example.com",
  // 09:00 bis 10:30 and 14:00 bis 15:00 Berlin time in summer.
  slots: [
    {
      id: "slot-1",
      start: Temporal.Instant.from("2026-09-17T07:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T08:30:00Z"),
    },
    {
      id: "slot-2",
      start: Temporal.Instant.from("2026-09-18T12:00:00Z"),
      end: Temporal.Instant.from("2026-09-18T13:00:00Z"),
    },
  ],
};

describe("renderTerminCreatedEmail", () => {
  it("says the Terminanfrage is created and waiting for responses", () => {
    const mail = renderTerminCreatedEmail(email);
    expect(mail.subject).toBe("Terminanfrage erstellt: Wir warten auf Rückmeldungen");
    expect(mail.html).toContain("Ihre Terminanfrage wurde erstellt.");
    expect(mail.text).toContain("Wir warten auf die Rückmeldungen.");
  });

  it("lists the Aktenzeichen and the windows in Berlin time", () => {
    const { html, text } = renderTerminCreatedEmail(email);
    for (const body of [html, text]) {
      expect(body).toContain("574 C 65412/26");
      expect(body).toContain("Donnerstag, 17.09.2026, 09:00 bis 10:30 Uhr");
      expect(body).toContain("Freitag, 18.09.2026, 14:00 bis 15:00 Uhr");
    }
  });

  it("names the court under the Aktenzeichen and as the place of the calendar events", () => {
    const mail = renderTerminCreatedEmail(email);
    expect(mail.html).toContain("Gericht: Court X");
    expect(mail.text).toContain("Aktenzeichen: 574 C 65412/26\nGericht: Court X\n");
    const calendar = mail.attachments.find(({ filename }) => filename === "terminanfrage.ics");
    expect(String(calendar?.content)).toContain("LOCATION:Court X");

    const without = renderTerminCreatedEmail({ ...email, court: null });
    expect(without.text).not.toContain("Gericht:");
  });

  it("links to the Termin as button and as plain link", () => {
    const { html, text } = renderTerminCreatedEmail(email);
    expect(html).toContain(`href="${terminUrl}"`);
    expect(text).toContain(`\n${terminUrl}\n`);
  });

  it("escapes the Aktenzeichen and the link in the HTML version", () => {
    const mail = renderTerminCreatedEmail({
      ...email,
      aktenzeichen: "<script>alert(1)</script>",
      terminUrl: 'http://localhost/x?a=1&b="><script>',
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("http://localhost/x?a=1&amp;b=&quot;&gt;&lt;script&gt;");
  });

  it("attaches the logo and a calendar file with the tentative windows", () => {
    const { attachments } = renderTerminCreatedEmail(email);
    expect(attachments.map(({ filename }) => filename)).toEqual([
      "bmjv-logo.png",
      "terminanfrage.ics",
    ]);
    const calendar = attachments[1]!;
    expect(calendar.contentType).toBe("text/calendar; charset=utf-8; method=PUBLISH");
    expect(String(calendar.content).match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(String(calendar.content)).toContain("STATUS:TENTATIVE");
  });
});
