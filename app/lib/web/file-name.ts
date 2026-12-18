// "574 C 7/26" and "Person Ä" become "574-C-7-26" and "Person-Ae": a file name every system
// accepts. Umlauts and ß are spelled out, other accents dropped, and every run of characters but
// A–Z, a–z and 0–9 becomes one "-". Such a name needs no encoding in a Content-Disposition header.
const UMLAUTS: Record<string, string> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  Ä: "Ae",
  Ö: "Oe",
  Ü: "Ue",
  ß: "ss",
};

export const fileNamePart = (value: string) =>
  value
    .replaceAll(/[äöüÄÖÜß]/g, (umlaut) => UMLAUTS[umlaut] ?? "")
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(/[^A-Za-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "");

// The parts as one file name with the extension, leaving out parts that are empty once cleaned.
export const fileName = (parts: readonly string[], extension: string) =>
  `${parts.map(fileNamePart).filter(Boolean).join("-")}.${extension}`;
