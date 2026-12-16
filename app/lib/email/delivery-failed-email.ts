import html from "html-template-tag";

import type { UndeliveredMessage } from "../../core/domain/delivery-failure.ts";
import {
  Divider,
  Facts,
  Footer,
  Header,
  Layout,
  Warning,
  logoAttachment,
  renderFooterText,
  renderHeaderText,
} from "./email-parts.ts";

// No Figma node yet: built like the deadline notice (node 2509-212764), see its kitchen-sink entry.
const HEADING = {
  one: "Eine Nachricht an Verfahrensbeteiligte wurde nicht zugestellt.",
  several: "Nachrichten an Verfahrensbeteiligte wurden nicht zugestellt.",
};
// What to check: the contacts of the channels that failed, singular or plural as many failed.
const CONTACT = {
  email: { one: "die E-Mail-Adresse", several: "die E-Mail-Adressen" },
  erv: { one: "die SAFE-ID", several: "die SAFE-IDs" },
};
// Only an invitation can be sent again (see loadGuestRows).
const RESEND = "Eine Einladung können Sie in der Terminanfrage erneut senden.";
// Each guest has a link of their own.
const OTHER_WAY = {
  one: "Sie können den Link zur Terminanfrage auch auf anderem Weg weitergeben.",
  several: "Sie können die Links zur Terminanfrage auch auf anderem Weg weitergeben.",
};
const LINK = "Zur Terminanfrage";

export type DeliveryFailedEmail = {
  aktenzeichen: string;
  // The name of the court. Older Terminanfragen have none.
  court: string | null;
  // At least one.
  undelivered: readonly UndeliveredMessage[];
  // The detail page of the Terminanfrage, which lists the guests and sends invitations again.
  terminUrl: string;
};

const heading = ({ undelivered }: DeliveryFailedEmail) =>
  undelivered.length === 1 ? HEADING.one : HEADING.several;

const subject = (email: DeliveryFailedEmail) => `${heading(email)} ${email.aktenzeichen}.`;

const oneOrSeveral = (count: number) => (count === 1 ? "one" : "several");

// What the judge can do, for the channels and kinds of message that failed and how many guests.
// Each message is to another guest on its channel, so the messages of a channel count its contacts.
function body({ undelivered }: DeliveryFailedEmail) {
  const contacts = (["email", "erv"] as const).flatMap((channel) => {
    const count = undelivered.filter((message) => message.channel === channel).length;
    return count > 0 ? [CONTACT[channel][oneOrSeveral(count)]] : [];
  });
  const check = `Prüfen Sie ${contacts.join(" oder ")}.`;
  const resend = undelivered.some(({ kind }) => kind === "invitation");
  const guests = new Set(undelivered.map(({ guestId }) => guestId)).size;
  return [check, ...(resend ? [RESEND] : []), OTHER_WAY[oneOrSeveral(guests)]].join(" ");
}

const KIND = { invitation: "Einladung", reminder: "Erinnerung" } as const;
const CHANNEL = { email: "per E-Mail", erv: "über das ERV" } as const;

// "Person A: Einladung per E-Mail".
const itemOf = ({ guest, kind, channel }: UndeliveredMessage) =>
  `${guest}: ${KIND[kind]} ${CHANNEL[channel]}`;

function facts({ aktenzeichen, court }: DeliveryFailedEmail) {
  return [
    ...(court ? ([["Gericht", court]] as const) : []),
    ["Aktenzeichen", aktenzeichen],
  ] as const;
}

function renderText(email: DeliveryFailedEmail) {
  return [
    ...renderHeaderText(),
    "",
    heading(email),
    "",
    ...email.undelivered.map((message) => `- ${itemOf(message)}`),
    "",
    body(email),
    "",
    `${LINK}:`,
    email.terminUrl,
    "",
    ...facts(email).map(([label, value]) => `${label}: ${value}`),
    "",
    "--",
    ...renderFooterText(),
    "",
  ].join("\n");
}

// Tells the judge which invitations and reminders did not reach the guests, found after the judge
// sent them (see delivery-failure.ts), and what they can do about it.
export function renderDeliveryFailedEmail(email: DeliveryFailedEmail) {
  return {
    subject: subject(email),
    text: renderText(email),
    html: Layout(
      { subject: subject(email), preheader: body(email) },
      html`$${Header()} $${Divider("0 0 40px 0")}
        <tr>
          <td>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              $${Warning({
                heading: heading(email),
                items: email.undelivered.map(itemOf),
                body: body(email),
                links: [{ label: LINK, url: email.terminUrl }],
              })}
              $${Facts(facts(email))} $${Divider("8px 0 24px 0")} $${Footer()}
            </table>
          </td>
        </tr>`,
    ),
    attachments: [logoAttachment()],
  };
}
