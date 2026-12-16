// @vitest-environment node
import { describe, expect, it } from "vitest";

import { renderDeliveryFailedEmail, type DeliveryFailedEmail } from "./delivery-failed-email.ts";

const terminUrl = "http://localhost:3000/verhandlungstermin-finder/overview/a1";
const email: DeliveryFailedEmail = {
  aktenzeichen: "574 C 65412/26",
  court: "Court X",
  undelivered: [{ guest: "Person A", kind: "invitation", channel: "email" }],
  terminUrl,
};
const several: DeliveryFailedEmail = {
  ...email,
  undelivered: [
    { guest: "Person A", kind: "invitation", channel: "email" },
    { guest: "DE.Example.1", kind: "reminder", channel: "erv" },
  ],
};

describe("renderDeliveryFailedEmail", () => {
  it("says in the subject that a message was not delivered, with the Aktenzeichen", () => {
    expect(renderDeliveryFailedEmail(email).subject).toBe(
      "Eine Nachricht an Verfahrensbeteiligte wurde nicht zugestellt. 574 C 65412/26.",
    );
    expect(renderDeliveryFailedEmail(several).subject).toBe(
      "Nachrichten an Verfahrensbeteiligte wurden nicht zugestellt. 574 C 65412/26.",
    );
  });

  it("names each guest with what did not reach them and how", () => {
    const { html, text } = renderDeliveryFailedEmail(several);

    expect(html).toContain("Person A: Einladung per E-Mail");
    expect(html).toContain("DE.Example.1: Erinnerung über das ERV");
    expect(text).toContain(
      "- Person A: Einladung per E-Mail\n- DE.Example.1: Erinnerung über das ERV\n",
    );
  });

  it("escapes what the judge entered", () => {
    const { html } = renderDeliveryFailedEmail({
      ...email,
      undelivered: [{ guest: "<b>Person A</b>", kind: "invitation", channel: "email" }],
    });

    expect(html).toContain("&lt;b&gt;Person A&lt;/b&gt;");
    expect(html).not.toContain("<b>Person A</b>");
  });

  it("tells the judge what to do next", () => {
    const { html, text } = renderDeliveryFailedEmail(email);

    for (const body of [html, text]) {
      expect(body).toContain("Prüfen Sie die E-Mail-Adresse oder SAFE-ID.");
      expect(body).toContain("Eine Einladung können Sie in der Terminanfrage erneut senden.");
      expect(body).toContain(
        "Sie können den Link zur Terminanfrage auch auf anderem Weg weitergeben.",
      );
    }
  });

  it("links to the Terminanfrage, as link and as plain text", () => {
    const { html, text } = renderDeliveryFailedEmail(email);

    expect(html).toContain(`href="${terminUrl}"`);
    expect(text).toContain(`Zur Terminanfrage:\n${terminUrl}\n`);
  });

  it("lists the court and the Aktenzeichen, and leaves the court out without one", () => {
    expect(renderDeliveryFailedEmail(email).text).toContain(
      "Gericht: Court X\nAktenzeichen: 574 C 65412/26\n",
    );
    const { html, text } = renderDeliveryFailedEmail({ ...email, court: null });
    expect(text).not.toContain("Gericht:");
    expect(html).not.toContain("Gericht");
  });
});
