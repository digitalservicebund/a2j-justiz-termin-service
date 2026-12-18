import PDFDocument from "pdfkit";

import { PRODUCT_NAME } from "../web/page-meta.ts";
// KERN's Fira Sans as TrueType: PDF cannot embed the WOFF2 files KERN ships (see fonts/OFL.txt).
// Vite inlines them into the bundle as data URLs, so rendering does not read files at runtime.
import fontRegular from "./fonts/FiraSans-Regular.ttf?inline";
import fontBold from "./fonts/FiraSans-SemiBold.ttf?inline";

// What every PDF of the app shares: A4, PDF/A-2b for archiving (the ERV and the eAkte expect it),
// PDF/UA-1 for accessibility, and KERN's Fira Sans embedded instead of the standard PDF fonts.

// Declares the document as PDF/UA-1. PDF/A-2 only allows the pdfuaid property in the XMP metadata
// with an extension schema that describes it.
const PDF_UA_METADATA = `
<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
  <pdfaExtension:schemas>
    <rdf:Bag>
      <rdf:li rdf:parseType="Resource">
        <pdfaSchema:schema>PDF/UA Universal Accessibility Schema</pdfaSchema:schema>
        <pdfaSchema:namespaceURI>http://www.aiim.org/pdfua/ns/id/</pdfaSchema:namespaceURI>
        <pdfaSchema:prefix>pdfuaid</pdfaSchema:prefix>
        <pdfaSchema:property>
          <rdf:Seq>
            <rdf:li rdf:parseType="Resource">
              <pdfaProperty:name>part</pdfaProperty:name>
              <pdfaProperty:valueType>Integer</pdfaProperty:valueType>
              <pdfaProperty:category>internal</pdfaProperty:category>
              <pdfaProperty:description>Indicates which part of ISO 14289 the document follows</pdfaProperty:description>
            </rdf:li>
          </rdf:Seq>
        </pdfaSchema:property>
      </rdf:li>
    </rdf:Bag>
  </pdfaExtension:schemas>
</rdf:Description>
<rdf:Description rdf:about="" xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/">
  <pdfuaid:part>1</pdfuaid:part>
</rdf:Description>
`;

// KERN colours, as in the e-mails.
export const COLOR = {
  text: "#131525",
  muted: "#51577a",
  action: "#2044aa",
  border: "#c0c3d5",
  noteBackground: "#f2f3f7",
};

// A4 in points, with 20 mm margins.
export const MARGIN = 57;
export const MM = 72 / 25.4;

export type FontName = "regular" | "bold";

const fontData = (dataUrl: string) =>
  Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");

// A new tagged PDF/A-2b and PDF/UA-1 document with the fonts "regular" and "bold", and the bytes
// it will have once `doc.end()` is called. Pass more pdfkit options, such as the bottom margin, in
// `options`.
export function createPdfDocument({
  title,
  subject,
  options = {},
}: {
  title: string;
  subject: string;
  options?: PDFKit.PDFDocumentOptions;
}): { doc: PDFKit.PDFDocument; done: Promise<Buffer> } {
  const doc = new PDFDocument({
    size: "A4",
    // pdfkit ignores `margins` when `margin` is set.
    ...(options.margins ? {} : { margin: MARGIN }),
    // No standard font: PDF/A requires every font to be embedded.
    font: null as unknown as string,
    subset: "PDF/A-2b",
    pdfVersion: "1.7",
    tagged: true,
    displayTitle: true,
    lang: "de-DE",
    info: { Title: title, Subject: subject, Author: PRODUCT_NAME },
    ...options,
  });
  doc.appendXML(PDF_UA_METADATA);
  doc.registerFont("regular", fontData(fontRegular));
  doc.registerFont("bold", fontData(fontBold));

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  return { doc, done };
}

// Draws a text with `link` set, giving its link annotations (one per line) a description. pdfkit
// leaves their Contents empty, which PDF/UA does not accept. A PDF text string must be a String
// object: pdfkit writes a plain string as a PDF name.
export function withLinkContents(doc: PDFKit.PDFDocument, contents: string, draw: () => void) {
  const link = doc.link;
  doc.link = (x, y, w, h, url, options) =>
    link.call(doc, x, y, w, h, url, {
      ...options,
      Contents: new String(contents) as unknown as string,
    });
  try {
    draw();
  } finally {
    doc.link = link;
  }
}
