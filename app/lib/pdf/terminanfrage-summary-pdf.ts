import {
  answerText,
  confirmedIn,
  guestLabel,
  messageResult,
  messageTitle,
  type SummaryGuest,
  type TerminanfrageSummary,
} from "../../core/domain/terminanfrage-summary.ts";
import {
  formatDateTime,
  formatDaySpan,
  formatRange,
  formatRangeLong,
  formatResponseDeadline,
  formatTime,
} from "../../core/domain/time/format.ts";
import { COLOR, createPdfDocument, MARGIN, type FontName } from "./pdf-document.ts";

export const SUMMARY_TITLE = "Zusammenfassung der Terminanfrage";

// Room below the text for the footer of every page.
const BOTTOM = MARGIN + 28;
// A heading is not left alone at the bottom of a page: it needs this much room for what follows.
const KEEP_WITH_NEXT = 70;

type Options = {
  // The moment the summary describes, printed as "Stand".
  now: Temporal.Instant;
  // Where the Terminanfrage stands, as the overview names it, e.g. "Bestätigter Termin".
  statusText: string;
};

// "Seite 1 von 3" and what the summary is about, on every page, so loose pages in the case file
// still say where they belong.
export const footerText = (aktenzeichen: string, stand: string, page: number, pages: number) =>
  `Terminanfrage ${aktenzeichen} · Stand ${stand} · Seite ${page} von ${pages}`;

// The facts of the Terminanfrage at the top, as label and value.
export function factRows(
  summary: TerminanfrageSummary,
  { statusText }: Pick<Options, "statusText">,
): Array<[string, string]> {
  const rows: Array<[string, string | null]> = [
    ["Aktenzeichen", summary.aktenzeichen],
    ["Gericht", summary.court],
    ["Richterin oder Richter", summary.judge],
    ["Status", statusText],
    ["Termin", summary.confirmed && formatRangeLong(summary.confirmed)],
    [
      "Rückmeldedatum",
      summary.responseDeadline && formatResponseDeadline(summary.responseDeadline),
    ],
    [
      "Mindestdauer",
      summary.minDurationMinutes === null ? null : `${summary.minDurationMinutes} Minuten`,
    ],
    ["Erstellt am", formatDateTime(summary.createdAt)],
  ];
  return rows.filter((row): row is [string, string] => row[1] !== null);
}

// What the summary says about one guest, line by line, below the guest's name.
export function guestLines(guest: SummaryGuest, now: Temporal.Instant): string[] {
  const lines: string[] = [];
  // The heading names the guest; the contacts it does not show yet follow.
  const label = guestLabel(guest);
  if (guest.email && guest.email !== label) lines.push(`E-Mail: ${guest.email}`);
  if (guest.safeId && guest.safeId !== label) lines.push(`SAFE-ID: ${guest.safeId}`);
  if (guest.viaGeneralLink) lines.push("Hat über den allgemeinen Link geantwortet");
  lines.push(
    guest.answeredAt ? `Rückmeldung am ${formatDateTime(guest.answeredAt)}` : "Keine Rückmeldung",
  );
  if (guest.absences.length > 0) {
    lines.push(
      `Abwesenheiten: ${guest.absences.map(({ start, end }) => formatDaySpan(start, end)).join("; ")}`,
    );
  }
  if (!guest.viaGeneralLink && guest.messages.length === 0) lines.push("Nicht eingeladen");
  for (const message of guest.messages) {
    lines.push(
      `${messageTitle(message)} am ${formatDateTime(message.at)}: ${messageResult(message, now)}`,
    );
  }
  return lines;
}

// The Zusammenfassung of a Terminanfrage as a PDF/A-2b and PDF/UA-1 document of as many A4 pages as
// it needs, for the judge to file with the case. It holds no survey link or token: the PDF may be
// passed on, and nobody may answer for a guest with it.
export function renderTerminanfrageSummaryPdf(
  summary: TerminanfrageSummary,
  options: Options,
): Promise<Buffer> {
  const { now } = options;
  const stand = formatDateTime(now);
  const { doc, done } = createPdfDocument({
    title: SUMMARY_TITLE,
    subject: `Aktenzeichen ${summary.aktenzeichen}`,
    options: {
      margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: BOTTOM },
      // The footer says "Seite x von y", so it is drawn once all pages exist.
      bufferPages: true,
    },
  });

  const left = MARGIN;
  const width = doc.page.width - 2 * MARGIN;
  const root = doc.struct("Document");
  doc.addStructure(root);

  const write = (
    value: string,
    font: FontName,
    size: number,
    { color = COLOR.text, indent = 0 }: { color?: string; indent?: number } = {},
  ) =>
    doc
      .font(font)
      .fontSize(size)
      .fillColor(color)
      .text(value, left + indent, doc.y, { width: width - indent, lineGap: 2 });
  const add = (type: string, draw: () => void) => root.add(doc.struct(type, {}, draw));
  // A new page when the heading and the start of what follows would not fit any more.
  const keepWithNext = () => {
    if (doc.y > doc.page.height - BOTTOM - KEEP_WITH_NEXT) doc.addPage();
  };
  const heading = (type: "H1" | "H2" | "H3", value: string) => {
    keepWithNext();
    const size = { H1: 18, H2: 14, H3: 11.5 }[type];
    add(type, () => write(value, "bold", size));
    doc.moveDown(type === "H3" ? 0.2 : 0.4);
  };
  // A list of lines, tagged as one, each line indented below the heading it belongs to.
  const list = (lines: string[]) => {
    const structure = doc.struct("L");
    root.add(structure);
    for (const line of lines) {
      structure.add(
        doc.struct("LI", {}, [
          doc.struct("LBody", {}, () => {
            write(line, "regular", 10, { indent: 10 });
          }),
        ]),
      );
    }
    structure.end();
  };

  heading("H1", SUMMARY_TITLE);
  add("P", () => write(`Stand: ${stand}`, "regular", 10, { color: COLOR.muted }));
  doc.moveDown(1);

  heading("H2", "Verhandlungsdaten");
  for (const [label, value] of factRows(summary, options)) {
    add("P", () => {
      doc.font("bold").fontSize(10).fillColor(COLOR.text);
      doc.text(`${label}: `, left, doc.y, { width, lineGap: 2, continued: true });
      doc.font("regular").text(value);
    });
  }
  doc.moveDown(1);

  heading("H2", "Zeitfenster und Rückmeldungen");
  if (summary.slots.length === 0) add("P", () => write("Keine Zeitfenster.", "regular", 10));
  for (const slot of summary.slots) {
    const chosen = confirmedIn(slot, summary.confirmed);
    heading("H3", formatRange(slot));
    if (chosen) {
      add("P", () =>
        write(
          `Gewählter Termin: ${formatTime(chosen.start)} bis ${formatTime(chosen.end)} Uhr`,
          "bold",
          10,
        ),
      );
    }
    if (summary.guests.length === 0) {
      add("P", () => write("Keine Verfahrensbeteiligten.", "regular", 10));
    } else {
      list(summary.guests.map((guest) => `${guestLabel(guest)}: ${answerText(slot, guest)}`));
    }
    doc.moveDown(0.6);
  }
  doc.moveDown(0.4);

  heading("H2", "Verfahrensbeteiligte");
  if (summary.guests.length === 0) {
    add("P", () => write("Keine Verfahrensbeteiligten.", "regular", 10));
  }
  for (const guest of summary.guests) {
    heading("H3", guestLabel(guest));
    list(guestLines(guest, now));
    doc.moveDown(0.6);
  }

  root.end();

  // The footer of every page, as an artifact: it repeats what the document already says.
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index++) {
    doc.switchToPage(index);
    // Text below the bottom margin would start a new page.
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.markContent("Artifact", { type: "Pagination" });
    doc
      .moveTo(left, doc.page.height - MARGIN - 8)
      .lineTo(left + width, doc.page.height - MARGIN - 8)
      .lineWidth(0.5)
      .strokeColor(COLOR.border)
      .stroke();
    doc
      .font("regular")
      .fontSize(8.5)
      .fillColor(COLOR.muted)
      .text(
        footerText(summary.aktenzeichen, stand, index - range.start + 1, range.count),
        left,
        doc.page.height - MARGIN,
        { width, lineBreak: false },
      );
    doc.endMarkedContent();
    doc.page.margins.bottom = bottom;
  }

  doc.end();
  return done;
}
