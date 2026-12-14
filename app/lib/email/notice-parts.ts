import html from "html-template-tag";

import { COLOR, FONT, TextRow, escaped, textStyle } from "./email-parts.ts";

// The parts of the mails about the Rückmeldedatum: a warning box with a link, then the facts of
// the Terminanfrage as labels over values (Figma nodes 2929:133901 and 2971:148263). They look like
// the warning box and fields of survey-finished-email.ts, which could use them as well.

// KERN's warning colours, written out because mail clients do not support CSS variables.
const WARNING = { border: "#d58100", background: "#ffe7b6", icon: "#925400" };

export type NoticeLink = { label: string; url: string };

// A label over its value, such as "Aktenzeichen" over "574 C 65412/26".
export type NoticeField = { label: string; value: string };

function ArrowLink({ label, url }: NoticeLink) {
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

// The warning box: a coloured heading with a warning sign over the text, if any, and the links.
export function Warning({
  heading,
  body,
  links,
}: {
  heading: string;
  body: string | null;
  links: NoticeLink[];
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
          <td style="padding:8px 16px 16px 16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              $${body ? TextRow({ children: html`${body}`, padding: "8px 0 0 0", size: 18, color: COLOR.text }) : ""}
              $${links.map(ArrowLink).join("")}
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}

function Field({ label, value }: NoticeField, width: string) {
  return html`<td class="stack" valign="top" width="${width}" style="padding:0 16px 24px 0;">
    <p style="$${textStyle(14, 20, COLOR.muted)}">${label}</p>
    <p style="padding-top:8px;$${textStyle(21, 28, COLOR.text, true)}">${value}</p>
  </td>`;
}

// The fields two to a row, as the design places the court beside the Aktenzeichen.
export function Fields(fields: NoticeField[]) {
  const rows: NoticeField[][] = [];
  for (let index = 0; index < fields.length; index += 2) rows.push(fields.slice(index, index + 2));
  return html`<tr>
    <td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        $${rows
          .map(
            (row) =>
              html`<tr>
                $${row.map((field) => Field(field, "50%")).join("")}
              </tr>`,
          )
          .join("")}
      </table>
    </td>
  </tr>`;
}

// The same facts in the text version of a mail: "Aktenzeichen: 574 C 65412/26".
export const fieldsText = (fields: NoticeField[]) =>
  fields.map(({ label, value }) => `${label}: ${value}`);
