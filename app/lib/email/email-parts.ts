import html from "html-template-tag";

import {
  contactLinks,
  legalLinks,
  operatorLinks,
  pilotLinks,
  type Link,
} from "../../components/shared/footer-links.ts";
import { PRODUCT_NAME } from "../web/page-meta.ts";
// Vite inlines the image into the bundle as a data URL, so the mails do not read files at runtime.
import logoDataUrl from "./bmjv-logo.png?inline";

const PRODUCT_TAGLINE = "Onlinedienste der Justiz";
const LOGO_CID = "bmjv-logo@justiz-termin-service";
// bmjv-logo.png is flattened onto white: clients that darken the page (Gmail, Outlook.com) leave
// images alone, so the black lettering would otherwise vanish on a dark background.
const LOGO_PNG = Buffer.from(logoDataUrl.slice(logoDataUrl.indexOf(",") + 1), "base64");
const LOGO_ALT = "Bundesministerium der Justiz und für Verbraucherschutz";
const ADDRESS =
  "DigitalService GmbH des Bundes, Prinzessinnenstraße 8-14, 10969 Berlin, Berlin, Deutschland.";

// KERN colours, written out because mail clients do not support CSS variables.
export const COLOR = {
  text: "#131525",
  muted: "#51577a",
  action: "#2044aa",
  border: "#c0c3d5",
  white: "#ffffff",
};

// Mail clients without webfont support (Gmail, Outlook) would fall back to an arbitrary font.
export const FONT = "Arial, Helvetica, sans-serif";

export const textStyle = (size: number, lineHeight: number, color: string, bold = false) =>
  `margin:0;font-family:${FONT};font-size:${size}px;line-height:${lineHeight}px;color:${color};${bold ? "font-weight:bold;" : ""}`;

// The `html` tag escapes every `${}` and returns plain strings, so a component's result must go into
// its parent through `$${}` (no second escaping). It also drops `${}` in URI attributes such as
// href and style; those take `$${}`, with `escaped` for values that are not constants.
export const escaped = (value: string) => html`${value}`;

export function Anchor(link: Link, size: number) {
  return html`<a
    href="$${escaped(link.href)}"
    style="color:${COLOR.action};text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;font-family:${FONT};font-size:${String(size)}px;line-height:24px;"
    >${link.label}</a
  >`;
}

type TextRowProps = {
  children: string;
  padding: string;
  size: number;
  color: string;
  lineHeight?: number;
  bold?: boolean;
};

export function TextRow({ children, padding, size, color, lineHeight = 24, bold }: TextRowProps) {
  return html`<tr>
    <td style="padding:${padding};$${textStyle(size, lineHeight, color, bold)}">$${children}</td>
  </tr>`;
}

export function Divider(padding: string) {
  return html`<tr>
    <td style="padding:${padding};border-top:1px solid ${COLOR.border};font-size:0;line-height:0;">
      &nbsp;
    </td>
  </tr>`;
}

// Hidden text that mail clients show next to the subject in the inbox list.
function Preheader(text: string) {
  return html`<div
    style="display:none;mso-hide:all;font-size:1px;line-height:1px;color:${COLOR.white};"
  >
    ${text}$${"&nbsp;&zwnj;".repeat(40)}
  </div>`;
}

export function Header() {
  return html`<tr>
    <td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td class="stack" valign="top" style="padding:0 0 16px 0;">
            <p style="$${textStyle(26, 32, COLOR.text, true)}">${PRODUCT_NAME}</p>
            <p style="$${textStyle(21, 32, COLOR.muted)}">${PRODUCT_TAGLINE}</p>
          </td>
          <td
            class="stack stack-logo"
            valign="top"
            align="right"
            width="181"
            style="padding:0 0 16px 0;"
          >
            <img
              src="cid:${LOGO_CID}"
              width="181"
              height="99"
              border="0"
              alt="${LOGO_ALT}"
              style="display:block;width:181px;height:99px;font-family:${FONT};font-size:14px;line-height:18px;color:${COLOR.text};"
            />
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}

export function Button(label: string, url: string) {
  return html`<tr>
    <td style="padding:0 0 16px 0;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td
            align="center"
            bgcolor="${COLOR.action}"
            style="background-color:${COLOR.action};border-radius:4px;mso-padding-alt:12px 24px 12px 24px;"
          >
            <a
              href="$${escaped(url)}"
              style="display:inline-block;padding:12px 24px 12px 24px;font-family:${FONT};font-size:18px;line-height:24px;font-weight:bold;color:${COLOR.white};text-decoration:none;"
              >${label}</a
            >
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}

const CONTACT_TITLE = "Kontakt und Teilnahme";
const LEGAL_TITLE = "Rechtliche Hinweise";

// Links within the app are left out: they are paths, not full URLs, and are about the browser the
// page is open in, such as the cookie settings.
const linksForEmail = (links: Link[]) => links.filter(({ wrapInRouterLink }) => !wrapInRouterLink);

function LinkGroup(title: string, links: Link[]) {
  return html`$${TextRow({ children: html`${title}`, padding: "0 0 4px 0", size: 18, color: COLOR.text, bold: true })}
    <tr>
      <td style="padding:0 0 24px 0;">
        $${links.map((link) => Anchor(link, 18)).join("&nbsp;&nbsp;&nbsp; ")}
      </td>
    </tr>`;
}

export function Footer() {
  const pilot = pilotLinks[0]!;
  const operator = operatorLinks[0]!;
  const muted = { color: COLOR.muted, size: 18 };

  return html`$${LinkGroup(CONTACT_TITLE, contactLinks)}
  $${LinkGroup(LEGAL_TITLE, linksForEmail(legalLinks))}
  $${TextRow({ ...muted, padding: "0 0 8px 0", children: html`Ein Pilotprojekt des $${Anchor(pilot, 18)}.` })}
  $${TextRow({ ...muted, padding: "0 0 8px 0", children: html`Umsetzung und Betrieb durch $${Anchor(operator, 18)}.` })}
  $${TextRow({ children: html`${ADDRESS}`, padding: "0", size: 16, color: COLOR.muted })}`;
}

export function Layout(
  { subject, preheader }: { subject: string; preheader: string },
  children: string,
) {
  return html`<!DOCTYPE html>
    <html
      lang="de"
      xmlns="http://www.w3.org/1999/xhtml"
      xmlns:v="urn:schemas-microsoft-com:vml"
      xmlns:o="urn:schemas-microsoft-com:office:office"
    >
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta http-equiv="X-UA-Compatible" content="IE=edge" />
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
        <meta name="x-apple-disable-message-reformatting" />
        <meta
          name="format-detection"
          content="telephone=no, date=no, address=no, email=no, url=no"
        />
        <title>${subject}</title>
        <!--[if mso]>
          <noscript
            ><xml
              ><o:OfficeDocumentSettings
                ><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings
              ></xml
            ></noscript
          >
        <![endif]-->
        <style>
          @media only screen and (max-width: 480px) {
            .stack {
              display: block !important;
              width: 100% !important;
            }
            .stack-logo {
              padding: 16px 0 0 0 !important;
              text-align: left !important;
            }
            .gutter {
              padding-left: 16px !important;
              padding-right: 16px !important;
            }
          }
        </style>
      </head>
      <body style="margin:0;padding:0;background-color:${COLOR.white};">
        $${Preheader(preheader)}
        <table
          role="presentation"
          width="100%"
          cellpadding="0"
          cellspacing="0"
          border="0"
          bgcolor="${COLOR.white}"
          style="background-color:${COLOR.white};"
        >
          <tr>
            <td align="center" class="gutter" style="padding:24px 24px 24px 24px;">
              <!--[if mso]><table role="presentation" width="608" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
              <table
                role="presentation"
                width="100%"
                cellpadding="0"
                cellspacing="0"
                border="0"
                style="max-width:608px;"
              >
                $${children}
              </table>
              <!--[if mso]></td></tr></table><![endif]-->
            </td>
          </tr>
        </table>
      </body>
    </html>`;
}

function renderLinkGroupText(title: string, links: Link[]) {
  return [title, ...links.map(({ label, href }) => `${label}: ${href}`), ""];
}

export function renderFooterText() {
  const pilot = pilotLinks[0]!;
  const operator = operatorLinks[0]!;

  return [
    ...renderLinkGroupText(CONTACT_TITLE, contactLinks),
    ...renderLinkGroupText(LEGAL_TITLE, linksForEmail(legalLinks)),
    `Ein Pilotprojekt des ${pilot.label} (${pilot.href}).`,
    `Umsetzung und Betrieb durch ${operator.label} (${operator.href}).`,
    ADDRESS,
  ];
}

export function renderHeaderText() {
  return [PRODUCT_NAME, PRODUCT_TAGLINE];
}

export function logoAttachment() {
  return {
    filename: "bmjv-logo.png",
    content: LOGO_PNG,
    contentType: "image/png",
    cid: LOGO_CID,
    contentDisposition: "inline" as const,
  };
}

export function Slots(slots: string[]) {
  return html`<tr>
    <td style="padding:0 0 16px 0;">
      <ul style="margin:0;padding:0 0 0 24px;">
        $${slots
          .map(
            (slot) =>
              html`<li style="font-size:18px;line-height:24px;color:${COLOR.text};">${slot}</li>`,
          )
          .join("")}
      </ul>
    </td>
  </tr>`;
}

// KERN's warning colours, written out because mail clients do not support CSS variables.
const WARNING = { border: "#d58100", background: "#ffe7b6", icon: "#925400" };

export type EmailLink = { label: string; url: string };

// A link with an arrow in front, as in the warning box of the designs.
function ArrowLink({ label, url }: EmailLink) {
  return html`<tr>
    <td style="padding:8px 0 0 0;">
      <a
        href="$${escaped(url)}"
        style="color:${COLOR.action};text-decoration:none;font-family:${FONT};font-size:18px;line-height:24px;"
        ><span aria-hidden="true">&#8594;&nbsp;</span
        ><span
          style="text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;"
          >${label}</span
        ></a
      >
    </td>
  </tr>`;
}

// A bulleted list in the warning box.
function WarningItems(items: readonly string[]) {
  return html`<tr>
    <td style="padding:0 0 8px 0;">
      <ul style="margin:0;padding:0 0 0 24px;">
        $${items
          .map((item) => html`<li style="$${textStyle(18, 24, COLOR.text)}">${item}</li>`)
          .join("")}
      </ul>
    </td>
  </tr>`;
}

// The warning box of the designs: a coloured heading with a warning sign over an optional list, an
// optional text and the links.
export function Warning({
  heading,
  items = [],
  body,
  links,
}: {
  heading: string;
  items?: readonly string[];
  body?: string;
  links: EmailLink[];
}) {
  return html`<tr>
    <td style="padding:0 0 40px 0;">
      <table
        role="presentation"
        width="100%"
        cellpadding="0"
        cellspacing="0"
        border="0"
        style="border:2px solid ${WARNING.border};border-collapse:separate;"
      >
        <tr>
          <td
            bgcolor="${WARNING.background}"
            style="background-color:${WARNING.background};padding:16px 16px 16px 16px;border-bottom:1px solid ${WARNING.border};"
          >
            <p style="$${textStyle(21, 28, COLOR.text, true)}">
              <span aria-hidden="true" style="color:${WARNING.icon};">&#9888;&#65038;&nbsp;</span
              >${heading}
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 16px 16px 16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              $${items.length > 0 ? WarningItems(items) : ""}
              $${body ? TextRow({ children: html`${body}`, padding: "0 0 8px 0", size: 18, color: COLOR.text }) : ""}
              $${links.map(ArrowLink).join("")}
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}

// A label over its value, as the designs show the court and the Aktenzeichen.
function Field(label: string, value: string, width: string) {
  return html`<td class="stack" valign="top" width="${width}" style="padding:0 16px 24px 0;">
    <p style="$${textStyle(14, 20, COLOR.muted)}">${label}</p>
    <p style="padding-top:8px;$${textStyle(21, 28, COLOR.text, true)}">${value}</p>
  </td>`;
}

// The facts of a Terminanfrage, two to a row, as the designs show court, Aktenzeichen and
// Rückmeldedatum. A row with one fact takes the whole width. Each row is a table of its own, so a
// single fact below does not squeeze the two above it.
export function Facts(facts: ReadonlyArray<readonly [label: string, value: string]>) {
  const rows: Array<Array<readonly [string, string]>> = [];
  for (let index = 0; index < facts.length; index += 2) rows.push(facts.slice(index, index + 2));
  return rows
    .map(
      (row) =>
        html`<tr>
          <td>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                $${row.map(([label, value]) => Field(label, value, row.length === 2 ? "50%" : "100%")).join("")}
              </tr>
            </table>
          </td>
        </tr>`,
    )
    .join("");
}
