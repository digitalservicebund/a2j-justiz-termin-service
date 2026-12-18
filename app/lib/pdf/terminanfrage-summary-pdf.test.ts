// @vitest-environment node
import { extractLinks, extractText, getDocumentProxy, getMeta } from "unpdf";
import { describe, expect, it } from "vitest";

import type { TerminanfrageSummary } from "../../core/domain/terminanfrage-summary.ts";
import {
  complexSummary,
  complexSummaryStatus,
  fixtureNow,
} from "./terminanfrage-summary-pdf.fixtures.ts";
import {
  factRows,
  footerText,
  guestLines,
  renderTerminanfrageSummaryPdf,
  SUMMARY_TITLE,
} from "./terminanfrage-summary-pdf.ts";

// pdf.js puts line breaks where the PDF wraps a paragraph.
const flat = (value: string) => value.replaceAll(/\s+/g, " ");

async function render(summary: TerminanfrageSummary = complexSummary) {
  const pdf = await renderTerminanfrageSummaryPdf(summary, {
    now: fixtureNow,
    statusText: complexSummaryStatus,
  });
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const { text: pages } = await extractText(doc);
  return { pdf, doc, pages: pages.map(flat), text: flat(pages.join(" ")) };
}

const empty: TerminanfrageSummary = {
  aktenzeichen: "1 C 1/26",
  court: null,
  judge: "Judge B",
  createdAt: Temporal.Instant.from("2026-10-01T08:00:00Z"),
  status: "open",
  responseDeadline: null,
  minDurationMinutes: null,
  confirmed: null,
  slots: [],
  guests: [],
};

describe("renderTerminanfrageSummaryPdf", () => {
  it("states the facts of the Terminanfrage at the top", async () => {
    const { pages } = await render();

    for (const expected of [
      SUMMARY_TITLE,
      "Stand: 20.10.2026, 14:30 Uhr",
      "Aktenzeichen: 12 C 345/26 (Ü)",
      "Gericht: Court X, Zweigstelle",
      "Richterin oder Richter: Judge A",
      "Status: Bestätigter Termin",
      "Termin: Dienstag, 27. Oktober 2026 von 10:00 bis 11:30",
      "Rückmeldedatum: Montag, 12. Oktober 2026, 23:59 Uhr",
      "Mindestdauer: 90 Minuten",
      "Erstellt am: 28.09.2026, 14:58 Uhr",
    ]) {
      expect(pages[0]).toContain(expected);
    }
  });

  it("lists every answer per Zeitfenster, with the chosen Termin", async () => {
    const { text } = await render();

    for (const expected of [
      "Dienstag, 27.10.2026, 09:00 bis 13:00 Uhr Gewählter Termin: 10:00 bis 11:30 Uhr",
      "Person A: Ja",
      "person.b@example.com: Ja, nur 09:30 bis 12:00 Uhr",
      "person.b@example.com: Ja, nur 09:00 bis 09:45 Uhr und 10:30 bis 11:30 Uhr",
      "DE.Example.00000000-0000-4000-8000-00000000000c.0001: Nein",
      "Person E: keine Rückmeldung",
      "Person F: keine Angabe (beim Antworten ausgeschlossen)",
      "Guest K (Kanzlei Ä & Ö): Ja",
    ]) {
      expect(text).toContain(expected);
    }
  });

  it("records how each guest was invited and what became of it", async () => {
    const { text } = await render();

    for (const expected of [
      "Einladung per E-Mail am 28.09.2026, 15:05 Uhr: nicht zugestellt: als unzustellbar zurückgekommen",
      "Einladung per E-Mail am 30.09.2026, 10:20 Uhr: versendet",
      "Einladung über das ERV am 28.09.2026, 15:06 Uhr: nicht zugestellt: SAFE-ID im ERV unbekannt",
      "Einladung außerhalb der Anwendung am 29.09.2026, 12:00 Uhr: von der Richterin oder dem Richter vermerkt",
      "Erinnerung über das ERV am 12.10.2026, 06:00 Uhr: nicht zugestellt: vom ERV als ungültig abgelehnt",
      "Erinnerung per E-Mail am 12.10.2026, 06:00 Uhr: versendet",
      "Einladung über das ERV am 20.10.2026, 14:28 Uhr: Antwort des ERV ausstehend",
      "nicht zugestellt: keine Antwort des ERV",
      "nicht zugestellt: vom ERV abgelehnt",
      "Person H E-Mail: person.h@example.com Keine Rückmeldung Nicht eingeladen",
      "Hat über den allgemeinen Link geantwortet",
      "Rückmeldung am 05.10.2026, 11:01 Uhr",
      "Abwesenheiten: 2. November 2026; 16. bis 27. November 2026; 21. Dezember 2026 bis 8. Januar 2027",
    ]) {
      expect(text).toContain(expected);
    }
  });

  it("numbers the pages and names the Aktenzeichen on each", async () => {
    const { doc, pages } = await render();

    expect(doc.numPages).toBeGreaterThan(1);
    pages.forEach((page, index) => {
      expect(page).toContain(
        footerText("12 C 345/26 (Ü)", "20.10.2026, 14:30 Uhr", index + 1, doc.numPages),
      );
    });
  });

  it("holds no link, so nobody can answer for a guest with it", async () => {
    const { doc, pdf } = await render();

    const { links } = await extractLinks(doc);
    expect(links.flat()).toEqual([]);
    expect(pdf.toString("latin1")).not.toMatch(/\/URI|\/anfrage\//);
  });

  it("is a tagged PDF/A-2b and PDF/UA-1 with embedded fonts", async () => {
    const { doc, pdf } = await render();

    const { info, metadata } = await getMeta(doc);
    expect(info.Title).toBe(SUMMARY_TITLE);
    expect(info.Subject).toBe("Aktenzeichen 12 C 345/26 (Ü)");
    expect(info.Language).toBe("de-DE");
    expect(metadata?.get("pdfaid:part")).toBe("2");
    expect(metadata?.get("pdfaid:conformance")).toBe("B");
    expect(metadata?.get("pdfuaid:part")).toBe("1");
    const raw = pdf.toString("latin1");
    expect(raw).toMatch(/FiraSans-Regular/);
    expect(raw).not.toMatch(/\/BaseFont \/Helvetica/);

    type Node = { role?: string; children?: Node[] };
    const roles: Array<string | undefined> = [];
    const walk = (node: Node) => {
      roles.push(node.role);
      node.children?.forEach(walk);
    };
    walk((await (await doc.getPage(1)).getStructTree()) as Node);
    expect(roles.filter((role) => role === "H1")).toHaveLength(1);
    expect(roles).toEqual(expect.arrayContaining(["H2", "H3", "L", "LI", "LBody"]));
  });

  it("says so when there are no Zeitfenster and no guests", async () => {
    const { doc, text } = await render(empty);

    expect(doc.numPages).toBe(1);
    expect(text).toContain("Keine Zeitfenster.");
    expect(text).toContain("Keine Verfahrensbeteiligten.");
    expect(text).not.toContain("Gericht:");
    expect(text).not.toContain("Termin:");
  });
});

describe("factRows", () => {
  it("leaves out what the Terminanfrage does not have", () => {
    expect(factRows(empty, { statusText: "Offen für Rückmeldungen" })).toEqual([
      ["Aktenzeichen", "1 C 1/26"],
      ["Richterin oder Richter", "Judge B"],
      ["Status", "Offen für Rückmeldungen"],
      ["Erstellt am", "01.10.2026, 10:00 Uhr"],
    ]);
  });
});

describe("guestLines", () => {
  const base = complexSummary.guests[0]!;

  it("names the contacts the heading does not show", () => {
    expect(
      guestLines(
        { ...base, name: null, email: "person.b@example.com", safeId: "DE.X" },
        fixtureNow,
      ),
    ).toEqual(expect.arrayContaining(["SAFE-ID: DE.X"]));
    expect(
      guestLines(
        { ...base, name: null, email: "person.b@example.com", safeId: "DE.X" },
        fixtureNow,
      ),
    ).not.toContain("E-Mail: person.b@example.com");
  });

  it("does not call a guest of the general link uninvited", () => {
    const lines = guestLines(
      { ...base, viaGeneralLink: true, messages: [], answeredAt: null },
      fixtureNow,
    );
    expect(lines).toEqual([
      "E-Mail: person.a@example.com",
      "Hat über den allgemeinen Link geantwortet",
      "Keine Rückmeldung",
    ]);
  });
});
