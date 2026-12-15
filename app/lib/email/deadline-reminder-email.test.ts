// @vitest-environment node
import { describe, expect, it } from "vitest";

import { renderDeadlineReminderEmail } from "./deadline-reminder-email.ts";

const surveyUrl = "http://localhost:3000/verhandlungstermin-finder/anfrage/tok-1";
const email = {
  aktenzeichen: "574 C 65412/26",
  court: "Court X",
  // A Monday.
  responseDeadline: Temporal.PlainDate.from("2026-11-30"),
  surveyUrl,
};

describe("renderDeadlineReminderEmail", () => {
  it("asks for the availability by today in the subject", () => {
    expect(renderDeadlineReminderEmail(email).subject).toBe(
      "Teilen Sie spätestens noch heute Ihre Verfügbarkeiten.",
    );
  });

  it("names the day of the Rückmeldedatum in the preview text", () => {
    const { html } = renderDeadlineReminderEmail(email);

    expect(html).toContain("Rückmeldung spätestens am Montag, 30. November 2026.");
  });

  it("names the court in the heading", () => {
    const { html, text } = renderDeadlineReminderEmail(email);
    const heading =
      "Geben Sie spätestens noch heute Ihre Verfügbarkeiten an, damit das Court X darauf Rücksicht nehmen kann.";

    expect(html).toContain(heading);
    expect(text).toContain(heading);
  });

  it("names the court in general without one", () => {
    const { html, text } = renderDeadlineReminderEmail({ ...email, court: null });
    const heading =
      "Geben Sie spätestens noch heute Ihre Verfügbarkeiten an, damit das Gericht darauf Rücksicht nehmen kann.";

    expect(html).toContain(heading);
    expect(text).toContain(heading);
  });

  it("links to the personal survey with its label, as link and as plain text", () => {
    const { html, text } = renderDeadlineReminderEmail(email);

    expect(html).toContain(`href="${surveyUrl}"`);
    expect(html).toContain("Verfügbarkeiten angeben");
    expect(text).toContain(`Verfügbarkeiten angeben:\n${surveyUrl}\n`);
  });

  it("lists the court, the Aktenzeichen and the end of the Rückmeldedatum", () => {
    const { html, text } = renderDeadlineReminderEmail(email);

    for (const body of [html, text]) {
      expect(body).toContain("Court X");
      expect(body).toContain("574 C 65412/26");
      expect(body).toContain("Rückmeldung spätestens am");
    }
    expect(html).toContain("Montag, 30. November 2026, 23:59 Uhr");
    expect(text).toContain(
      "Gericht: Court X\nAktenzeichen: 574 C 65412/26\nRückmeldung spätestens am: Montag, 30. November 2026, 23:59 Uhr\n",
    );
  });

  it("leaves the court fact out without a court", () => {
    const { html, text } = renderDeadlineReminderEmail({ ...email, court: null });

    expect(text).not.toContain("Gericht:");
    expect(html).not.toContain(">Gericht<");
  });

  it("escapes the Aktenzeichen in the HTML version", () => {
    const { html } = renderDeadlineReminderEmail({ ...email, aktenzeichen: "<b>A 1</b>" });

    expect(html).toContain("&lt;b&gt;A 1&lt;/b&gt;");
    expect(html).not.toContain("<b>A 1</b>");
  });

  it("attaches only the logo, no calendar", () => {
    const { attachments } = renderDeadlineReminderEmail(email);

    expect(attachments.map(({ filename }) => filename)).toEqual(["bmjv-logo.png"]);
  });
});
