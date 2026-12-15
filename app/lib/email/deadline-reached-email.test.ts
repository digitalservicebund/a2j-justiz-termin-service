// @vitest-environment node
import { describe, expect, it } from "vitest";

import { renderDeadlineReachedEmail } from "./deadline-reached-email.ts";

const selectUrl = "http://localhost:3000/verhandlungstermin-finder/overview/a1/select";
const email = {
  aktenzeichen: "574 C 65412/26",
  court: "Court X",
  // A Monday.
  responseDeadline: Temporal.PlainDate.from("2026-11-30"),
  selectUrl,
};

describe("renderDeadlineReachedEmail", () => {
  it("names the Aktenzeichen in the subject", () => {
    expect(renderDeadlineReachedEmail(email).subject).toBe(
      "Das Rückmeldedatum liegt in der Vergangenheit. 574 C 65412/26.",
    );
  });

  it("says the deadline is over and that few guests will still answer", () => {
    const { html, text } = renderDeadlineReachedEmail(email);

    for (const body of [html, text]) {
      expect(body).toContain("Das Rückmeldedatum liegt in der Vergangenheit.");
      expect(body).toContain(
        "Es ist unwahrscheinlich, dass Verfahrensbeteiligte jetzt noch ihre Verfügbarkeiten angeben.",
      );
    }
  });

  it("asks the judge to choose a Termin in the preview text", () => {
    expect(renderDeadlineReachedEmail(email).html).toContain(
      "Wählen Sie jetzt einen Termin aus, um die blockierten Zeitfenster für alle wieder freizugeben.",
    );
  });

  it("links to the review of the windows with its label, as link and as plain text", () => {
    const { html, text } = renderDeadlineReachedEmail(email);

    expect(html).toContain(`href="${selectUrl}"`);
    expect(html).toContain("Zeitfenster überprüfen");
    expect(text).toContain(`Zeitfenster überprüfen:\n${selectUrl}\n`);
  });

  it("lists the court, the Aktenzeichen and the end of the Rückmeldedatum", () => {
    const { html, text } = renderDeadlineReachedEmail(email);

    expect(html).toContain("Court X");
    expect(html).toContain("574 C 65412/26");
    expect(html).toContain("Montag, 30. November 2026, 23:59 Uhr");
    expect(text).toContain(
      "Gericht: Court X\nAktenzeichen: 574 C 65412/26\nRückmeldung spätestens am: Montag, 30. November 2026, 23:59 Uhr\n",
    );
  });

  it("leaves the court fact out without a court", () => {
    const { html, text } = renderDeadlineReachedEmail({ ...email, court: null });

    expect(text).not.toContain("Gericht:");
    expect(html).not.toContain(">Gericht<");
  });

  it("escapes the Aktenzeichen in the HTML version", () => {
    const { html } = renderDeadlineReachedEmail({ ...email, aktenzeichen: "<b>A 1</b>" });

    expect(html).toContain("&lt;b&gt;A 1&lt;/b&gt;");
    expect(html).not.toContain("<b>A 1</b>");
  });

  it("attaches only the logo, no calendar", () => {
    const { attachments } = renderDeadlineReachedEmail(email);

    expect(attachments.map(({ filename }) => filename)).toEqual(["bmjv-logo.png"]);
  });
});
