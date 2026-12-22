// @vitest-environment node
import { describe, expect, it } from "vitest";
import { xjustizErrors } from "~tests/xjustiz";

import { ERV_INVITATION_FILE_NAME, ervInvitationMessage } from "./erv-invitation-message.ts";

const message = {
  aktenzeichen: "574 C 7/26",
  // Amtsgericht Biberach an der Riß
  courtCode: "B2402",
  recipient: "Person A",
  messageId: "00000000-0000-4000-8000-0000000000a1",
  documentId: "00000000-0000-4000-8000-0000000000d1",
  version: "0123abc",
  now: Temporal.Instant.from("2026-11-25T23:30:00Z"),
};

const text = (xml: string, element: string) =>
  [...xml.matchAll(new RegExp(`<tns:${element}[^>]*>([^<]*)</tns:${element}>`, "g"))].map(
    ([, value]) => value,
  );

describe("ervInvitationMessage", () => {
  it("is a valid XJustiz 3.6.2 message", async () => {
    expect(await xjustizErrors(ervInvitationMessage(message))).toEqual([]);
  });

  it("stays valid with characters XML has to escape", async () => {
    const xml = ervInvitationMessage({
      ...message,
      aktenzeichen: "1 <A> & 2/26",
      recipient: `Person "B" & Söhne <Kanzlei> d'Ä`,
    });

    expect(await xjustizErrors(xml)).toEqual([]);
    expect(text(xml, "sonstige")).toEqual([
      "Person &quot;B&quot; &amp; Söhne &lt;Kanzlei&gt; d&apos;Ä",
    ]);
    expect(text(xml, "kurzrubrum")).toEqual([
      "Terminanfrage zum Aktenzeichen 1 &lt;A&gt; &amp; 2/26",
    ]);
  });

  it("names the court by its code as sender and as the authority of the case", () => {
    const xml = ervInvitationMessage(message);
    const court = '<tns:gericht listVersionID="3.8"><code>B2402</code></tns:gericht>';

    expect(xml).toContain('<tns:nachrichtenkopf xjustizVersion="3.6.2">');
    expect(xml.split(court)).toHaveLength(3);
    expect(xml.indexOf(court)).toBeLessThan(xml.indexOf("<tns:empfaenger>"));
    expect(xml.lastIndexOf(court)).toBeGreaterThan(xml.indexOf("<tns:instanzdaten>"));
    // Only the recipient is named in free text.
    expect(text(xml, "sonstige")).toEqual(["Person A"]);
    expect(text(xml, "aktenzeichen.unbekannt")).toEqual(["true"]);
    expect(text(xml, "eigeneNachrichtenID")).toEqual([message.messageId]);
    expect(text(xml, "erstellungszeitpunkt")).toEqual(["2026-11-25T23:30:00.000Z"]);
    expect(text(xml, "nameDesProdukts")).toEqual(["Verhandlungstermin-Finder"]);
    expect(text(xml, "herstellerDesProdukts")).toEqual(["DigitalService GmbH des Bundes"]);
    expect(text(xml, "version")).toEqual(["0123abc"]);
  });

  it("names a closed court by its code too", async () => {
    // Amtsgericht Haltern, "aufgelöst-" in the list.
    const xml = ervInvitationMessage({ ...message, courtCode: "R2710" });

    expect(await xjustizErrors(xml)).toEqual([]);
    expect(xml).toContain('<tns:gericht listVersionID="3.8"><code>R2710</code></tns:gericht>');
  });

  it("names Testgericht, which the code list does not know, by its name", async () => {
    const xml = ervInvitationMessage({ ...message, courtCode: "F-TEST" });

    expect(await xjustizErrors(xml)).toEqual([]);
    expect(xml).not.toContain("<tns:gericht");
    expect(text(xml, "sonstige")).toEqual(["Testgericht", "Person A", "Testgericht"]);
  });

  it("names the service as sender of a Terminanfrage without a court", async () => {
    const xml = ervInvitationMessage({ ...message, courtCode: null });

    expect(await xjustizErrors(xml)).toEqual([]);
    expect(xml).not.toContain("<tns:gericht");
    expect(text(xml, "sonstige")).toEqual([
      "Verhandlungstermin-Finder",
      "Person A",
      "Verhandlungstermin-Finder",
    ]);
  });

  it("names the case by its Aktenzeichen", () => {
    expect(text(ervInvitationMessage(message), "kurzrubrum")).toEqual([
      "Terminanfrage zum Aktenzeichen 574 C 7/26",
    ]);
  });

  it("names a reminder as such in the short title, escaped", () => {
    const xml = ervInvitationMessage({ ...message, aktenzeichen: "1 <A> & 2/26", reminder: true });

    expect(text(xml, "kurzrubrum")).toEqual([
      "Erinnerung: Terminanfrage zum Aktenzeichen 1 &lt;A&gt; &amp; 2/26",
    ]);
  });

  it("keeps the short title of the invitation without the reminder flag", () => {
    expect(text(ervInvitationMessage({ ...message, reminder: false }), "kurzrubrum")).toEqual([
      "Terminanfrage zum Aktenzeichen 574 C 7/26",
    ]);
  });

  it("is a valid XJustiz message as a reminder", async () => {
    expect(await xjustizErrors(ervInvitationMessage({ ...message, reminder: true }))).toEqual([]);
  });

  it("carries the invitation PDF under the name the beA expects", () => {
    const xml = ervInvitationMessage(message);

    expect(text(xml, "id")).toEqual([message.documentId]);
    expect(xml).toContain(
      '<tns:dokumentklasse listVersionID="1.3"><code>001</code></tns:dokumentklasse>',
    );
    expect(text(xml, "anzeigename")).toEqual(["Nachrichtentext.pdf"]);
    expect(text(xml, "dateiname")).toEqual([ERV_INVITATION_FILE_NAME]);
    expect(xml).toContain(
      '<tns:bestandteil listVersionID="2.5"><code>001</code></tns:bestandteil>',
    );
  });

  // The whole message, so a change to its structure shows in the diff.
  it("sends the invitation as this XML", () => {
    expect(ervInvitationMessage(message)).toMatchInlineSnapshot(`
      "<?xml version="1.0" encoding="UTF-8"?>
      <tns:nachricht.gds.uebermittlungSchriftgutobjekte.0005005 xmlns:tns="http://www.xjustiz.de">
        <tns:nachrichtenkopf xjustizVersion="3.6.2">
          <tns:erstellungszeitpunkt>2026-11-25T23:30:00.000Z</tns:erstellungszeitpunkt>
          <tns:absender>
            <tns:informationen>
              <tns:auswahl_kommunikationspartner>
                <tns:gericht listVersionID="3.8"><code>B2402</code></tns:gericht>
              </tns:auswahl_kommunikationspartner>
            </tns:informationen>
            <tns:eigeneNachrichtenID>00000000-0000-4000-8000-0000000000a1</tns:eigeneNachrichtenID>
          </tns:absender>
          <tns:empfaenger>
            <tns:informationen>
              <tns:auswahl_kommunikationspartner>
                <tns:sonstige>Person A</tns:sonstige>
              </tns:auswahl_kommunikationspartner>
            </tns:informationen>
            <tns:auswahl_aktenzeichen>
              <tns:aktenzeichen.unbekannt>true</tns:aktenzeichen.unbekannt>
            </tns:auswahl_aktenzeichen>
          </tns:empfaenger>
          <tns:herstellerinformation>
            <tns:nameDesProdukts>Verhandlungstermin-Finder</tns:nameDesProdukts>
            <tns:herstellerDesProdukts>DigitalService GmbH des Bundes</tns:herstellerDesProdukts>
            <tns:version>0123abc</tns:version>
          </tns:herstellerinformation>
        </tns:nachrichtenkopf>
        <tns:grunddaten>
          <tns:verfahrensdaten>
            <tns:instanzdaten>
              <tns:auswahl_instanzbehoerde>
                <tns:gericht listVersionID="3.8"><code>B2402</code></tns:gericht>
              </tns:auswahl_instanzbehoerde>
              <tns:kurzrubrum>Terminanfrage zum Aktenzeichen 574 C 7/26</tns:kurzrubrum>
            </tns:instanzdaten>
          </tns:verfahrensdaten>
        </tns:grunddaten>
        <tns:schriftgutobjekte>
          <tns:dokument>
            <tns:identifikation>
              <tns:id>00000000-0000-4000-8000-0000000000d1</tns:id>
              <tns:nummerImUebergeordnetenContainer>1</tns:nummerImUebergeordnetenContainer>
            </tns:identifikation>
            <tns:xjustiz.fachspezifischeDaten>
              <tns:dokumentklasse listVersionID="1.3"><code>001</code></tns:dokumentklasse>
              <tns:anzeigename>Nachrichtentext.pdf</tns:anzeigename>
              <tns:datei>
                <tns:dateiname>Nachrichtentext.pdf</tns:dateiname>
                <tns:bestandteil listVersionID="2.5"><code>001</code></tns:bestandteil>
              </tns:datei>
            </tns:xjustiz.fachspezifischeDaten>
          </tns:dokument>
        </tns:schriftgutobjekte>
      </tns:nachricht.gds.uebermittlungSchriftgutobjekte.0005005>
      "
    `);
  });

  it("sends the reminder as this XML", () => {
    expect(ervInvitationMessage({ ...message, reminder: true })).toMatchInlineSnapshot(`
      "<?xml version="1.0" encoding="UTF-8"?>
      <tns:nachricht.gds.uebermittlungSchriftgutobjekte.0005005 xmlns:tns="http://www.xjustiz.de">
        <tns:nachrichtenkopf xjustizVersion="3.6.2">
          <tns:erstellungszeitpunkt>2026-11-25T23:30:00.000Z</tns:erstellungszeitpunkt>
          <tns:absender>
            <tns:informationen>
              <tns:auswahl_kommunikationspartner>
                <tns:gericht listVersionID="3.8"><code>B2402</code></tns:gericht>
              </tns:auswahl_kommunikationspartner>
            </tns:informationen>
            <tns:eigeneNachrichtenID>00000000-0000-4000-8000-0000000000a1</tns:eigeneNachrichtenID>
          </tns:absender>
          <tns:empfaenger>
            <tns:informationen>
              <tns:auswahl_kommunikationspartner>
                <tns:sonstige>Person A</tns:sonstige>
              </tns:auswahl_kommunikationspartner>
            </tns:informationen>
            <tns:auswahl_aktenzeichen>
              <tns:aktenzeichen.unbekannt>true</tns:aktenzeichen.unbekannt>
            </tns:auswahl_aktenzeichen>
          </tns:empfaenger>
          <tns:herstellerinformation>
            <tns:nameDesProdukts>Verhandlungstermin-Finder</tns:nameDesProdukts>
            <tns:herstellerDesProdukts>DigitalService GmbH des Bundes</tns:herstellerDesProdukts>
            <tns:version>0123abc</tns:version>
          </tns:herstellerinformation>
        </tns:nachrichtenkopf>
        <tns:grunddaten>
          <tns:verfahrensdaten>
            <tns:instanzdaten>
              <tns:auswahl_instanzbehoerde>
                <tns:gericht listVersionID="3.8"><code>B2402</code></tns:gericht>
              </tns:auswahl_instanzbehoerde>
              <tns:kurzrubrum>Erinnerung: Terminanfrage zum Aktenzeichen 574 C 7/26</tns:kurzrubrum>
            </tns:instanzdaten>
          </tns:verfahrensdaten>
        </tns:grunddaten>
        <tns:schriftgutobjekte>
          <tns:dokument>
            <tns:identifikation>
              <tns:id>00000000-0000-4000-8000-0000000000d1</tns:id>
              <tns:nummerImUebergeordnetenContainer>1</tns:nummerImUebergeordnetenContainer>
            </tns:identifikation>
            <tns:xjustiz.fachspezifischeDaten>
              <tns:dokumentklasse listVersionID="1.3"><code>001</code></tns:dokumentklasse>
              <tns:anzeigename>Nachrichtentext.pdf</tns:anzeigename>
              <tns:datei>
                <tns:dateiname>Nachrichtentext.pdf</tns:dateiname>
                <tns:bestandteil listVersionID="2.5"><code>001</code></tns:bestandteil>
              </tns:datei>
            </tns:xjustiz.fachspezifischeDaten>
          </tns:dokument>
        </tns:schriftgutobjekte>
      </tns:nachricht.gds.uebermittlungSchriftgutobjekte.0005005>
      "
    `);
  });

  it("is rejected by the schema when an ID is not a UUID", async () => {
    const errors = await xjustizErrors(ervInvitationMessage({ ...message, messageId: "m1" }));

    expect(errors).toEqual([expect.stringContaining("eigeneNachrichtenID")]);
  });
});
