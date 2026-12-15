// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { renderInvitationEmail } from "./invitation-email.ts";

const surveyUrl = "http://localhost:3000/verhandlungstermin-finder/anfrage/tok-1";
const email = {
  aktenzeichen: "574 C 65412/26",
  court: "Court X",
  // A Thursday.
  responseDeadline: Temporal.PlainDate.from("2026-09-10"),
  surveyUrl,
  // 09:00 bis 10:30 Berlin time in summer.
  slots: [
    {
      id: "slot-1",
      start: Temporal.Instant.from("2026-09-17T07:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T08:30:00Z"),
    },
  ],
};

describe("renderInvitationEmail", () => {
  it("invites the guest to the survey", () => {
    const mail = renderInvitationEmail(email);
    expect(mail.subject).toBe("Einladung zur Terminanfrage");
    expect(mail.html).toContain("Sie sind eingeladen");
    expect(mail.text).toContain("Sie sind eingeladen");
  });

  it("lists the Aktenzeichen and the windows in Berlin time", () => {
    const { html, text } = renderInvitationEmail(email);
    for (const body of [html, text]) {
      expect(body).toContain("574 C 65412/26");
      expect(body).toContain("Donnerstag, 17.09.2026, 09:00 bis 10:30 Uhr");
    }
  });

  it("names the court under the Aktenzeichen, when there is one", () => {
    const { html, text } = renderInvitationEmail(email);
    expect(html).toContain("Gericht: Court X");
    expect(text).toContain("Aktenzeichen: 574 C 65412/26\nGericht: Court X\n");

    const without = renderInvitationEmail({ ...email, court: null });
    expect(without.html).not.toContain("Gericht:");
    expect(without.text).not.toContain("Gericht:");
  });

  it("names the Rückmeldedatum with the weekday and the end of the day", () => {
    const { html, text } = renderInvitationEmail(email);
    expect(html).toContain("Rückmeldung spätestens am Donnerstag, 10. September 2026, 23:59 Uhr");
    expect(text).toContain(
      "Gericht: Court X\nRückmeldung spätestens am Donnerstag, 10. September 2026, 23:59 Uhr\n",
    );
  });

  it("names no Rückmeldedatum for a Terminanfrage that has none", () => {
    const without = renderInvitationEmail({ ...email, responseDeadline: null });
    expect(without.html).not.toContain("Rückmeldung spätestens");
    expect(without.text).not.toContain("Rückmeldung spätestens");
  });

  it("escapes the court in the HTML version", () => {
    const { html } = renderInvitationEmail({ ...email, court: "<b>Court X</b>" });
    expect(html).toContain("&lt;b&gt;Court X&lt;/b&gt;");
  });

  it("links to the personal survey as button and as plain link", () => {
    const { html, text } = renderInvitationEmail(email);
    expect(html).toContain(`href="${surveyUrl}"`);
    expect(text).toContain(`\n${surveyUrl}\n`);
  });

  it("escapes the Aktenzeichen in the HTML version", () => {
    const { html } = renderInvitationEmail({ ...email, aktenzeichen: "<b>A 1</b>" });
    expect(html).toContain("&lt;b&gt;A 1&lt;/b&gt;");
    expect(html).not.toContain("<b>A 1</b>");
  });

  it("attaches only the logo, no calendar", () => {
    const { attachments } = renderInvitationEmail(email);
    expect(attachments.map(({ filename }) => filename)).toEqual(["bmjv-logo.png"]);
  });

  it("embeds the logo from the bundle, inline under its content id", () => {
    const [logo] = renderInvitationEmail(email).attachments;
    expect(logo).toMatchObject({ contentType: "image/png", contentDisposition: "inline" });
    expect(logo!.content).toEqual(readFileSync(new URL("bmjv-logo.png", import.meta.url)));
  });
});
