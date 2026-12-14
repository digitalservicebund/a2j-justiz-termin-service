// @vitest-environment node
import { describe, expect, it } from "vitest";

import { renderDeadlineReachedEmail, renderDeadlineReminderEmail } from "./deadline-emails.ts";

const termin = {
  aktenzeichen: "574 C 65412/26",
  court: "Court X",
  responseDeadline: "2026-12-14",
};

describe("renderDeadlineReminderEmail", () => {
  const email = renderDeadlineReminderEmail({
    ...termin,
    surveyUrl: "https://example.com/survey/token-a",
  });

  it("asks the guest to answer today, naming the court", () => {
    expect(email.subject).toBe("Teilen Sie spätestens noch heute Ihre Verfügbarkeiten.");
    expect(email.text).toContain(
      "Geben Sie spätestens noch heute Ihre Verfügbarkeiten an, damit das Court X darauf Rücksicht nehmen kann.",
    );
    expect(email.html).toContain("Rückmeldung spätestens am Montag, 14. Dezember 2026");
  });

  it("links to the guest's survey", () => {
    expect(email.text).toContain("Verfügbarkeiten angeben:\nhttps://example.com/survey/token-a");
    expect(email.html).toContain('href="https://example.com/survey/token-a"');
  });

  it("lists the court, the Aktenzeichen and the deadline", () => {
    expect(email.text).toContain("Gericht: Court X");
    expect(email.text).toContain("Aktenzeichen: 574 C 65412/26");
    expect(email.text).toContain("Rückmeldung spätestens am: Montag, 14. Dezember 2026, 23:59 Uhr");
  });

  it("speaks of the court in general without a court", () => {
    const withoutCourt = renderDeadlineReminderEmail({
      ...termin,
      court: null,
      surveyUrl: "https://example.com/survey/token-a",
    });
    expect(withoutCourt.text).toContain("damit das Gericht darauf Rücksicht nehmen kann.");
    expect(withoutCourt.text).not.toContain("Gericht:");
  });

  it("escapes what it puts into the HTML", () => {
    const hostile = renderDeadlineReminderEmail({
      ...termin,
      aktenzeichen: "<b>1</b>",
      surveyUrl: "https://example.com/survey/token-a",
    });
    expect(hostile.html).not.toContain("<b>1</b>");
  });
});

describe("renderDeadlineReachedEmail", () => {
  const email = renderDeadlineReachedEmail({
    ...termin,
    terminUrl: "https://example.com/overview/a1",
  });

  it("tells the judge that the deadline was reached", () => {
    expect(email.subject).toBe("Das Rückmeldedatum wurde erreicht. 574 C 65412/26.");
    expect(email.text).toContain("Das Rückmeldedatum wurde erreicht.");
    expect(email.text).toContain(
      "Es ist unwahrscheinlich, dass Verfahrensbeteiligte jetzt noch ihre Verfügbarkeiten angeben.",
    );
  });

  it("links to the Terminanfrage", () => {
    expect(email.text).toContain("Zeitfenster überprüfen:\nhttps://example.com/overview/a1");
    expect(email.html).toContain('href="https://example.com/overview/a1"');
  });

  it("lists the court, the Aktenzeichen and the deadline", () => {
    expect(email.text).toContain("Gericht: Court X");
    expect(email.text).toContain("Aktenzeichen: 574 C 65412/26");
    expect(email.text).toContain("Rückmeldung spätestens am: Montag, 14. Dezember 2026, 23:59 Uhr");
  });

  it("attaches only the logo", () => {
    expect(email.attachments).toHaveLength(1);
  });
});
