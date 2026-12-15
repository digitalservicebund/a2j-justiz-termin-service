// @vitest-environment node
import jsQR from "jsqr";
import { extractLinks, extractText, getDocumentProxy, getMeta } from "unpdf";
import { describe, expect, it } from "vitest";

import {
  DESCRIPTION,
  HEADING,
  LINK_CONTENTS,
  LINK_HINT,
  LOGO_ALT,
  NO_REPLY,
  QR_ALT,
  REMINDER_TITLE,
  reminderHeading,
  qrCodeSquares,
  renderErvInvitationPdf,
  type ErvInvitationPdf,
} from "./erv-invitation-pdf.ts";

const surveyUrl = "http://localhost:3000/verhandlungstermin-finder/anfrage/tok-1";

// 09:00 to 10:30 Berlin time in summer.
const invitation: ErvInvitationPdf = {
  aktenzeichen: "574 C 7/26",
  court: "Court X",
  name: "Person A",
  // A Thursday.
  responseDeadline: Temporal.PlainDate.from("2026-09-10"),
  slots: [
    {
      id: "s1",
      start: Temporal.Instant.from("2026-09-17T07:00:00Z"),
      end: Temporal.Instant.from("2026-09-17T08:30:00Z"),
    },
  ],
  surveyUrl,
};

async function render(overrides: Partial<ErvInvitationPdf> = {}) {
  const pdf = await renderErvInvitationPdf({ ...invitation, ...overrides });
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const { text } = await extractText(doc, { mergePages: true });
  // pdf.js puts line breaks where the PDF wraps a paragraph.
  return { pdf, doc, text: text.replaceAll(/\s+/g, " ") };
}

describe("renderErvInvitationPdf", () => {
  it("renders one page with the invitation's texts", async () => {
    const { doc, text } = await render();

    expect(doc.numPages).toBe(1);
    for (const expected of [
      "Verhandlungstermin-Finder",
      HEADING,
      "Für: Person A",
      "Aktenzeichen: 574 C 7/26",
      "Gericht: Court X",
      "Rückmeldung spätestens am Donnerstag, 10. September 2026, 23:59 Uhr",
      "Vorgeschlagene Zeitfenster:",
      "Donnerstag, 17.09.2026, 09:00 bis 10:30 Uhr",
      DESCRIPTION,
      LINK_HINT,
      NO_REPLY,
    ]) {
      expect(text).toContain(expected);
    }
  });

  describe("as a reminder", () => {
    it("has the reminder's title", async () => {
      const { doc } = await render({ reminder: true });

      const { info } = await getMeta(doc);
      expect(REMINDER_TITLE).toBe("Erinnerung an die Terminanfrage");
      expect(info.Title).toBe("Erinnerung an die Terminanfrage");
    });

    it("has the reminder's heading, naming the court", async () => {
      const { text } = await render({ reminder: true });

      expect(text).toContain(
        "Geben Sie spätestens noch heute Ihre Verfügbarkeiten an, damit das Court X darauf Rücksicht nehmen kann.",
      );
      expect(text).not.toContain(HEADING);
    });

    it("names the court in general without one", async () => {
      const { text } = await render({ reminder: true, court: null });

      expect(text).toContain(reminderHeading(null));
      expect(reminderHeading(null)).toContain("damit das Gericht darauf");
    });

    it("lists no windows", async () => {
      const { text } = await render({ reminder: true });

      expect(text).not.toContain("Vorgeschlagene Zeitfenster");
      expect(text).not.toContain("Donnerstag, 17.09.2026, 09:00 bis 10:30 Uhr");
    });

    it("keeps the facts, the link, the QR code and the note that nobody reads a reply", async () => {
      const { doc, text } = await render({ reminder: true });

      for (const expected of [
        "Für: Person A",
        "Aktenzeichen: 574 C 7/26",
        "Gericht: Court X",
        "Rückmeldung spätestens am Donnerstag, 10. September 2026, 23:59 Uhr",
        DESCRIPTION,
        LINK_HINT,
        NO_REPLY,
      ]) {
        expect(text).toContain(expected);
      }
      expect(text.replaceAll(" ", "")).toContain(surveyUrl);
      const { links } = await extractLinks(doc);
      expect(new Set(links.flat())).toEqual(new Set([surveyUrl]));
    });

    it("tags the QR code figure and still one heading", async () => {
      const { doc } = await render({ reminder: true });

      type Node = { role?: string; alt?: string; children?: Node[] };
      const nodes: Node[] = [];
      const walk = (node: Node) => {
        nodes.push(node);
        node.children?.forEach(walk);
      };
      walk((await (await doc.getPage(1)).getStructTree()) as Node);

      expect(nodes.filter((node) => node.role === "H1")).toHaveLength(1);
      expect(nodes.filter((node) => node.role === "Figure").map((node) => node.alt)).toEqual([
        LOGO_ALT,
        QR_ALT,
      ]);
    });
  });

  it("leaves the Rückmeldedatum out without one", async () => {
    const { text } = await render({ responseDeadline: null });
    expect(text).not.toContain("Rückmeldung spätestens");
  });

  it("leaves the court out without one", async () => {
    const { text } = await render({ court: null });
    expect(text).not.toContain("Gericht:");
  });

  it("links the printed survey URL", async () => {
    const { doc, text } = await render();

    // A long URL wraps over lines.
    expect(text.replaceAll(" ", "")).toContain(surveyUrl);
    const { links } = await extractLinks(doc);
    // One link annotation per line of the URL.
    expect(new Set(links.flat())).toEqual(new Set([surveyUrl]));
  });

  it("leaves out the name line when the guest has no name", async () => {
    const { text } = await render({ name: null });

    expect(text).not.toContain("Für:");
  });

  it("is a tagged PDF/A-2b in German with its title", async () => {
    const { pdf, doc } = await render();

    const { info, metadata } = await getMeta(doc);
    expect(info.Title).toBe("Einladung zur Terminanfrage");
    expect(metadata?.get("pdfaid:part")).toBe("2");
    expect(metadata?.get("pdfaid:conformance")).toBe("B");
    const raw = pdf.toString("latin1");
    expect(raw).toContain("/MarkInfo");
    expect(raw).toContain("/Lang (de-DE)");
  });

  it("declares PDF/UA-1 in a way PDF/A-2 accepts", async () => {
    const { pdf, doc } = await render();

    const { metadata } = await getMeta(doc);
    expect(metadata?.get("pdfuaid:part")).toBe("1");
    // PDF/A-2 only allows the property together with an extension schema that describes it. The
    // XMP metadata is not compressed.
    expect(pdf.toString("utf8")).toContain("<pdfaSchema:prefix>pdfuaid</pdfaSchema:prefix>");
  });

  it("describes every link for assistive technology", async () => {
    const { doc } = await render();

    const annotations = await (await doc.getPage(1)).getAnnotations();
    const links = annotations.filter((annotation) => annotation.subtype === "Link");
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.contentsObj.str).toBe(LINK_CONTENTS);
  });

  it("tags a heading, a list, the link and both figures with their alternative texts", async () => {
    const { doc } = await render();

    type Node = { role?: string; alt?: string; children?: Node[] };
    const nodes: Node[] = [];
    const walk = (node: Node) => {
      nodes.push(node);
      node.children?.forEach(walk);
    };
    walk((await (await doc.getPage(1)).getStructTree()) as Node);

    const roles = nodes.map((node) => node.role);
    expect(roles.filter((role) => role === "H1")).toHaveLength(1);
    expect(roles).toEqual(expect.arrayContaining(["L", "LI", "Lbl", "LBody", "Link"]));
    const figures = nodes.filter((node) => node.role === "Figure").map((node) => node.alt);
    expect(figures).toEqual([LOGO_ALT, QR_ALT]);
  });

  it("embeds Fira Sans and no standard font", async () => {
    const { pdf } = await render();

    const raw = pdf.toString("latin1");
    expect(raw).toMatch(/\/FontFile2/);
    expect(raw).toMatch(/FiraSans-Regular/);
    expect(raw).not.toMatch(/\/BaseFont \/Helvetica/);
  });
});

// Paints the squares black on white, as a phone camera would see the printed code.
function scan(url: string) {
  const size = 200;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (const square of qrCodeSquares(url, size)) {
    for (let y = Math.round(square.y); y < Math.round(square.y + square.size); y++) {
      for (let x = Math.round(square.x); x < Math.round(square.x + square.size); x++) {
        pixels.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
      }
    }
  }
  return jsQR(pixels, size, size)?.data;
}

describe("qrCodeSquares", () => {
  it("draws a QR code that scans as the survey URL", () => {
    expect(scan(surveyUrl)).toBe(surveyUrl);
  });

  it("keeps a quiet zone of four modules inside the given size", () => {
    const squares = qrCodeSquares(surveyUrl, 200);
    const cell = squares[0]!.size;

    expect(Math.min(...squares.map((s) => s.x))).toBeCloseTo(4 * cell);
    expect(Math.max(...squares.map((s) => s.x + s.size))).toBeCloseTo(200 - 4 * cell);
  });
});
