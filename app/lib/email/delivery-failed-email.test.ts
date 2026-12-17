// @vitest-environment node
import { describe, expect, it } from "vitest";

import { renderDeliveryFailedEmail, type DeliveryFailedEmail } from "./delivery-failed-email.ts";

const terminUrl = "http://localhost:3000/verhandlungstermin-finder/overview/a1";
const email: DeliveryFailedEmail = {
  aktenzeichen: "574 C 65412/26",
  court: "Court X",
  undelivered: [{ guestId: "Person A", guest: "Person A", kind: "invitation", channel: "email" }],
  terminUrl,
};
const several: DeliveryFailedEmail = {
  ...email,
  undelivered: [
    { guestId: "Person A", guest: "Person A", kind: "invitation", channel: "email" },
    { guestId: "DE.Example.1", guest: "DE.Example.1", kind: "reminder", channel: "erv" },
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
      undelivered: [
        {
          guestId: "<b>Person A</b>",
          guest: "<b>Person A</b>",
          kind: "invitation",
          channel: "email",
        },
      ],
    });

    expect(html).toContain("&lt;b&gt;Person A&lt;/b&gt;");
    expect(html).not.toContain("<b>Person A</b>");
  });

  it("asks to check the address and offers to send the invitation again or pass on the link", () => {
    const { html, text } = renderDeliveryFailedEmail(email);

    for (const body of [html, text]) {
      expect(body).toContain(
        "Prüfen Sie die E-Mail-Adresse. Eine Einladung können Sie in der Terminanfrage erneut senden. Sie können den Link zur Terminanfrage auch auf anderem Weg weitergeben.",
      );
    }
  });

  it("asks to check only the contacts of the channels that failed", () => {
    const viaErv = renderDeliveryFailedEmail({
      ...email,
      undelivered: [{ guestId: "Person A", guest: "Person A", kind: "invitation", channel: "erv" }],
    });
    expect(viaErv.text).toContain("Prüfen Sie die SAFE-ID. Eine Einladung");
    expect(viaErv.text).not.toContain("E-Mail-Adresse");

    expect(renderDeliveryFailedEmail(several).text).toContain(
      "Prüfen Sie die E-Mail-Adresse oder die SAFE-ID. Eine Einladung",
    );
  });

  it("speaks of addresses, SAFE-IDs and links in the plural for several guests", () => {
    const { html, text } = renderDeliveryFailedEmail({
      ...email,
      undelivered: [
        { guestId: "p1", guest: "Person A", kind: "invitation", channel: "email" },
        { guestId: "p2", guest: "Person B", kind: "reminder", channel: "email" },
        { guestId: "p3", guest: "Person C", kind: "invitation", channel: "erv" },
        { guestId: "p4", guest: "Person D", kind: "invitation", channel: "erv" },
      ],
    });

    for (const body of [html, text]) {
      expect(body).toContain("Prüfen Sie die E-Mail-Adressen oder die SAFE-IDs.");
      expect(body).toContain("Sie können die Links zur Terminanfrage");
    }
  });

  it("mixes singular and plural by channel", () => {
    const { text } = renderDeliveryFailedEmail({
      ...email,
      undelivered: [
        { guestId: "p1", guest: "Person A", kind: "invitation", channel: "email" },
        { guestId: "p2", guest: "Person B", kind: "invitation", channel: "email" },
        { guestId: "p3", guest: "Person C", kind: "invitation", channel: "erv" },
      ],
    });

    expect(text).toContain("Prüfen Sie die E-Mail-Adressen oder die SAFE-ID.");
  });

  it("speaks of one link for one guest whose messages failed on both channels", () => {
    const { text } = renderDeliveryFailedEmail({
      ...email,
      undelivered: [
        { guestId: "p1", guest: "person.a@example.com", kind: "invitation", channel: "email" },
        { guestId: "p1", guest: "DE.Example.1", kind: "invitation", channel: "erv" },
      ],
    });

    expect(text).toContain("Prüfen Sie die E-Mail-Adresse oder die SAFE-ID.");
    expect(text).toContain("Sie können den Link zur Terminanfrage");
  });

  it("does not offer to send again when only reminders failed", () => {
    const { html, text } = renderDeliveryFailedEmail({
      ...email,
      undelivered: [{ guestId: "Person A", guest: "Person A", kind: "reminder", channel: "email" }],
    });

    for (const body of [html, text]) {
      expect(body).toContain(
        "Prüfen Sie die E-Mail-Adresse. Sie können den Link zur Terminanfrage auch auf anderem Weg weitergeben.",
      );
      expect(body).not.toContain("erneut senden");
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
