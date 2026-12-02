// Builds the two files behind the local public holidays, from public government sources:
//
// - app/core/domain/court/court-seats.json: the municipality every court in Bayern, Sachsen and
//   Thüringen sits in.
// - app/core/domain/court/local-holidays.json: the public holidays that only some municipalities of
//   those Länder observe.
//
// Usage: pnpm holidays:update
//
// Run it when GDS.Gerichte or one of the sources below changes, and review the diff. Courts whose
// municipality cannot be found are reported; settle them in SEAT_OVERRIDES. The requests go out one
// at a time with a pause in between, a few dozen in all.
import { readdir, readFile, writeFile } from "node:fs/promises";

import { strFromU8, unzipSync } from "fflate";

import { isPickable } from "../app/core/domain/court/court-code.ts";
import { log } from "../app/lib/infra/logging.ts";

const USER_AGENT = "Mozilla/5.0 (compatible; court holiday data update)";
const PAUSE_MS = 3000;

const COURT_DIR = new URL("../app/core/domain/court/", import.meta.url);

// The first letter of a court code, the Land in the municipality key and in the court directory.
const LAENDER = [
  { letter: "D", state: "BY", key: "09", directory: "09" },
  { letter: "U", state: "SN", key: "14", directory: "22" },
  { letter: "Y", state: "TH", key: "16", directory: "24" },
] as const;

const SOURCES = {
  courts:
    "https://www.justizadressen.nrw.de/de/nrw/behoerden (Orts- und Gerichtsverzeichnis, Ministerium der Justiz Nordrhein-Westfalen)",
  municipalities:
    "https://www.destatis.de/DE/Themen/Laender-Regionen/Regionales/Gemeindeverzeichnis/Administrativ/Archiv/GVAuszugQ/AuszugGV3QAktuell.xlsx (Statistisches Bundesamt, Gemeindeverzeichnis-Informationssystem GV-ISys)",
  bayern:
    "https://www.statistik.bayern.de/statistik/gebiet_bevoelkerung/zensus/himmelfahrt/index.php (Bayerisches Landesamt für Statistik, Zensus 2022)",
};

const DESTATIS_XLSX =
  "https://www.destatis.de/DE/Themen/Laender-Regionen/Regionales/Gemeindeverzeichnis/Administrativ/Archiv/GVAuszugQ/AuszugGV3QAktuell.xlsx?__blob=publicationFile";
const LFSTAT_LIST =
  "https://www.statistik.bayern.de/statistik/gebiet_bevoelkerung/zensus/himmelfahrt/index.php?Suchfeld=gemeindename&Eingabe=&feiertag=ja&sort=schluessel";
const directoryPage = (land: string, page: number) =>
  `https://www.justizadressen.nrw.de/de/nrw/behoerden?typ=&plz=&ort=&lkz=${land}&s=${page}`;

// Anlage zu § 1 FronleichnamsVO (Sachsen) vom 4. Mai 1993, geändert am 30. Mai 1995,
// https://www.revosax.sachsen.de/vorschrift/4142-FronleichnamsVO. "Rosentha" in the published text
// is Rosenthal. A place that is no municipality of its own any more keeps the holiday only as a part
// of the municipality it joined (§ 1 Satz 2).
const SACHSEN_FRONLEICHNAM = [
  "Königswartha",
  "Luga",
  "Luppa",
  "Luttowitz",
  "Neschwitz",
  "Prischwitz",
  "Puschwitz",
  "Radibor",
  "Salzenforst-Bolbritz",
  "Saritsch",
  "Sdier",
  "Dörgenhausen",
  "Dubring",
  "Hoske",
  "Kotten",
  "Sollschwitz",
  "Spohla",
  "Wittichenau",
  "Crostwitz",
  "Nebelschütz",
  "Ostro",
  "Panschwitz-Kuckau",
  "Ralbitz",
  "Räckelwitz",
  "Rosenthal",
];

// § 10 Abs. 1 ThürFGtG: until a Rechtsverordnung under § 2 Abs. 2 names the municipalities, and
// none has been issued, Fronleichnam stays a holiday where it was one in 1994. The Merkblatt of the
// Thüringer Innenministerium names those parts: the whole Landkreis Eichsfeld, which the Landratsamt
// confirms for its current area, and these places of the Unstrut-Hainich-Kreis and the
// Wartburgkreis, with their names of 1 May 1997.
const THUERINGEN_FRONLEICHNAM_DISTRICTS = ["16061"];
const THUERINGEN_FRONLEICHNAM_PLACES = [
  "Bickenriede",
  "Zella",
  "Katharinenberg",
  "Hildebrandshausen",
  "Lengenfeld unterm Stein",
  "Struth",
  "Beberstedt",
  "Hüpstedt",
  "Heyerode",
  "Geisa",
  "Buttlar",
  "Rockenstuhl",
  "Schleid",
  "Föhlritz",
  "Steinberg",
];

// Augsburg, kreisfreie Stadt: the Augsburger Hohes Friedensfest, Art. 1 Abs. 2 BayFTG.
const AUGSBURG = "09761000";

// Courts that neither the directory nor their name places, settled by hand. A seat that no public
// source names stays unknown (null), which the app treats like a missing court.
type Seat = { municipality: string | null; town: string | null };
const SEAT_OVERRIDES: Record<string, Seat> = {
  // The name says the Donau, the Oberpfalz, and the municipality, not the part of it.
  D8485: { municipality: "09185149", town: "Neuburg an der Donau" },
  D8552: { municipality: "09361000", town: "Amberg" },
  D8794: { municipality: "09172122", town: "Laufen" },
  D9372: { municipality: "09772145", town: "Gablingen" },
  Y6319: { municipality: "16054000", town: "Suhl" },
  // Neither the directory nor its name say where the chamber sits.
  U1130: { municipality: null, town: null },
  // § 65 Abs. 1 PatG
  D6261: { municipality: "09162000", town: "München" },
  // § 2 FGO
  D6263: { municipality: "09162000", town: "München" },
  // § 2 VwGO
  U8572: { municipality: "14713000", town: "Leipzig" },
  // § 40 Abs. 1 ArbGG
  Y6010: { municipality: "16051000", town: "Erfurt" },
  // § 92 Abs. 1 BRAO: the Anwaltsgericht sits where the Rechtsanwaltskammer does.
  D6657: { municipality: "09564000", town: "Nürnberg" },
  D8642: { municipality: "09162000", town: "München" },
  U6008: { municipality: "14612000", town: "Dresden" },
  Y6342: { municipality: "16051000", town: "Erfurt" },
  // § 100 Abs. 1 BRAO: the Anwaltsgerichtshof sits at the Oberlandesgericht.
  D6658: { municipality: "09162000", town: "München" },
  U8616: { municipality: "14612000", town: "Dresden" },
  Y6004: { municipality: "16053000", town: "Jena" },
};

const pause = () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));

async function download(url: string): Promise<Response> {
  await pause();
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) throw new Error(`download failed with status ${response.status}`);
  return response;
}

// "Neustadt a.d. Waldnaab" and "Neustadt a.d.Waldnaab, M" are the same name, and so are "Bautzen"
// and "Bautzen / Budyšin, Stadt".
const normalize = (name: string) =>
  name
    .split(/,| \/ /)[0]!
    .toLowerCase()
    .replaceAll(/[\s.\-/()]/g, "");

// "Dillingen" of "Dillingen an der Donau", which the municipality list writes "Dillingen a.d.Donau".
// "Kempten" of "Kempten (Allgäu)" and "Saalfeld" of "Saalfeld/Saale", too.
const firstName = (town: string) =>
  normalize(town.split(/\s+(?:an|am|in|im|ob|bei|a\.|i\.)\s|\s+(?:a\.|i\.)\S|\s*[(/]/)[0]!);

const decodeEntities = (text: string) =>
  text
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#039;", "'")
    .replaceAll("&nbsp;", " ");

type Municipality = { key: string; name: string; postcode: string };

// Satzart 60 of the GV-ISys extract is a municipality. Its key is Land, Regierungsbezirk, Kreis and
// Gemeinde, in columns C, D, E and G.
async function readMunicipalities(): Promise<Municipality[]> {
  const files = unzipSync(new Uint8Array(await (await download(DESTATIS_XLSX)).arrayBuffer()));
  const strings = [...strFromU8(files["xl/sharedStrings.xml"]!).matchAll(/<si>(.*?)<\/si>/gs)].map(
    ([, item]) => decodeEntities(item!.replaceAll(/<[^>]+>/g, "")),
  );
  const sheet = strFromU8(files["xl/worksheets/sheet2.xml"]!);
  const municipalities: Municipality[] = [];
  for (const [, row] of sheet.matchAll(/<row[^>]*>(.*?)<\/row>/gs)) {
    const cells: Record<string, string> = {};
    for (const [, column, attributes, body] of row!.matchAll(
      /<c r="([A-Z]+)\d+"([^>]*)>(.*?)<\/c>/gs,
    )) {
      const value = /<v>(.*?)<\/v>/s.exec(body!)?.[1] ?? "";
      cells[column!] = attributes!.includes('t="s"') ? strings[Number(value)]! : value;
    }
    if (cells.A !== "60") continue;
    const key = `${cells.C}${cells.D}${cells.E}${cells.G}`;
    if (!/^\d{8}$/.test(key)) throw new Error(`unexpected municipality key "${key}"`);
    municipalities.push({ key, name: cells.H ?? "", postcode: cells.N ?? "" });
  }
  if (municipalities.length < 10_000) throw new Error("the municipality list looks incomplete");
  return municipalities;
}

type Address = { postcode: string; town: string };

// The delivery address of every office in the Land, by XJustiz-ID. An ID listed more than once (a
// court and its registers) keeps its first address.
async function readCourtAddresses(land: string): Promise<Map<string, Address>> {
  const addresses = new Map<string, Address>();
  for (let page = 1; ; page += 1) {
    const html = await (await download(directoryPage(land, page))).text();
    for (const block of html.split("<h4>").slice(1)) {
      const id = /XJustiz-ID:<\/span>\s*([A-Z0-9]+)/.exec(block)?.[1];
      const delivery = /<strong>Lieferanschrift<\/strong><br>(.*?)<\/address>/s.exec(block)?.[1];
      const line = delivery
        ?.split("<br>")
        .map((part) => decodeEntities(part.replaceAll(/<[^>]+>/g, "").trim()))
        .find((part) => /^\d{5} /.test(part));
      if (!id || !line || addresses.has(id)) continue;
      addresses.set(id, { postcode: line.slice(0, 5), town: line.slice(6).trim() });
    }
    if (!html.includes('title="nächste Seite"')) return addresses;
  }
}

// Among several municipalities, the one whose town hall has the postcode, or failing that the only
// one in the same postcode area.
function byPostcode(candidates: Municipality[], postcode: string | undefined) {
  if (candidates.length <= 1 || !postcode)
    return candidates.length === 1 ? candidates[0] : undefined;
  for (const length of [5, 3]) {
    const same = candidates.filter((municipality) =>
      municipality.postcode.startsWith(postcode.slice(0, length)),
    );
    if (same.length === 1) return same[0];
  }
  return undefined;
}

// The municipality of a town in the Land: the one of that name, or else the one whose name starts
// like the town ("Mühldorf am Inn" is "Mühldorf a.Inn"), told apart by the postcode if need be.
function municipalityOf(
  town: string,
  postcode: string | undefined,
  municipalities: Municipality[],
): Municipality | undefined {
  const named = municipalities.filter(({ name }) => normalize(name) === normalize(town));
  if (named.length > 0) return byPostcode(named, postcode);
  const first = firstName(town);
  return byPostcode(
    municipalities.filter(({ name }) => firstName(name) === first),
    postcode,
  );
}

// The town an office without an entry in the directory is named after: "Amtsgericht Augsburg
// Zweigstelle Schwabmünchen", "… Strafvollstreckungskammer b.d. Amtsgericht Aichach",
// "Justizvollzugsanstalt Kempten".
function townOfName(name: string): string | undefined {
  const patterns = [
    /Zweigstelle ([^,]+)$/,
    /Außenstelle Landgericht (.+)$/,
    /Außenkammern (.+)$/,
    /b\.d\. Amtsger(?:icht|\.) (.+)$/,
    /Strafvollstreckungskammer (?:in )?([A-ZÄÖÜ][^ ]+)$/,
    /^(?:Amtsgericht|Landgericht|Arbeitsgericht|Sozialgericht|Verwaltungsgericht|Finanzgericht|Justizvollzugsanstalt|Jugendstrafvollzugsanstalt|Jugendstrafanstalt|Anwaltsgericht) (.+?)(?: mit .*| Sozialtherapeutische Anstalt)?$/,
  ];
  for (const pattern of patterns) {
    const town = pattern.exec(name)?.[1];
    if (town) return town.replace(/^St\. Georgen-/, "");
  }
  return undefined;
}

async function latestCodeList(): Promise<Array<[string, string]>> {
  const files = (await readdir(COURT_DIR)).filter((file) => /^GDS\.Gerichte_.*\.json$/.test(file));
  const latest = files.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
  if (!latest) throw new Error("no GDS.Gerichte code list found");
  const list = JSON.parse(await readFile(new URL(latest, COURT_DIR), "utf8")) as {
    daten: Array<[string, string]>;
  };
  return list.daten;
}

async function buildCourtSeats(municipalities: Municipality[]) {
  const courts = await latestCodeList();
  const seats: Record<string, Seat> = {};
  const unresolved: string[] = [];
  for (const { letter, key, directory } of LAENDER) {
    const inLand = municipalities.filter((municipality) => municipality.key.startsWith(key));
    const addresses = await readCourtAddresses(directory);
    for (const [code, name] of courts) {
      if (!code.startsWith(letter) || !isPickable(code, name)) continue;
      const override = SEAT_OVERRIDES[code];
      if (override) {
        seats[code] = override;
        continue;
      }
      // A register or a department has the code of its court with a suffix, and its address.
      const address = addresses.get(code) ?? addresses.get(code.slice(0, 5));
      const town = address?.town ?? townOfName(name);
      const municipality = town && municipalityOf(town, address?.postcode, inLand);
      if (!town || !municipality) {
        unresolved.push(
          `${code} ${name}: ${address ? `${address.postcode} ${address.town}` : (town ?? "-")}`,
        );
        continue;
      }
      seats[code] = { municipality: municipality.key, town };
    }
  }
  return { seats, unresolved };
}

async function readBavarianHolidayMunicipalities(): Promise<string[]> {
  const html = await (await download(LFSTAT_LIST)).text();
  const keys = [...new Set([...html.matchAll(/<br\/>(09\d{6})<\/td>/g)].map(([, key]) => key!))];
  if (keys.length < 1_500) throw new Error("the Bavarian list looks incomplete");
  return keys.sort();
}

const today = new Date().toISOString().slice(0, 10);

try {
  const municipalities = await readMunicipalities();
  const named = (key: string) => municipalities.find((municipality) => municipality.key === key);
  if (normalize(named(AUGSBURG)?.name ?? "") !== "augsburg") {
    throw new Error("09761000 is not Augsburg any more");
  }

  const { seats, unresolved } = await buildCourtSeats(municipalities);
  const bavarian = await readBavarianHolidayMunicipalities();

  // A place of the Saxon list that is still a municipality of its own counts as a whole; the
  // others are parts of a municipality.
  const saxon = municipalities.filter((municipality) => municipality.key.startsWith("14"));
  const saxonMunicipalities = SACHSEN_FRONLEICHNAM.flatMap((place) =>
    saxon.filter(({ name }) => normalize(name) === normalize(place)).map(({ key }) => key),
  );
  const saxonParts = SACHSEN_FRONLEICHNAM.filter(
    (place) => !saxon.some(({ name }) => normalize(name) === normalize(place)),
  );

  const courtSeats = {
    source: {
      description:
        "The municipality (Amtlicher Gemeindeschlüssel) each court in Bayern, Sachsen and Thüringen sits in, by its code in GDS.Gerichte, and the town of its delivery address.",
      courts: SOURCES.courts,
      municipalities: `${SOURCES.municipalities}. Quelle: Statistisches Bundesamt (Destatis)`,
      retrieved: today,
      script: "scripts/update-local-holidays.ts",
    },
    seats: Object.fromEntries(Object.entries(seats).sort(([a], [b]) => a.localeCompare(b))),
  };

  const localHolidays = {
    source: {
      description:
        "Public holidays that only some municipalities of a Land observe. municipalities: firm, by Amtlicher Gemeindeschlüssel. districts: firm, by the first five digits of the key (Kreis). parts: firm, only for a court in that part, matched by the town of its address.",
      retrieved: today,
      script: "scripts/update-local-holidays.ts",
    },
    holidays: [
      {
        name: "Mariä Himmelfahrt",
        state: "BY",
        region: "KATH",
        basis:
          "Art. 1 Abs. 1 Nr. 2 und Abs. 3 BayFTG: Gemeinden mit überwiegend katholischer Bevölkerung, festgestellt vom Landesamt für Statistik nach dem Zensus 2022",
        source: `${SOURCES.bayern}. Amtliches Werk nach § 5 Abs. 2 UrhG, Quelle: Bayerisches Landesamt für Statistik`,
        municipalities: bavarian,
        districts: [],
        parts: [],
      },
      {
        name: "Augsburger Friedensfest",
        state: "BY",
        region: "A",
        basis: "Art. 1 Abs. 2 BayFTG: im Gebiet der Stadt Augsburg",
        source: "https://www.gesetze-bayern.de/Content/Document/BayFTG-1",
        municipalities: [AUGSBURG],
        districts: [],
        parts: [],
      },
      {
        name: "Fronleichnam",
        state: "SN",
        region: "BZ",
        basis:
          "§ 1 FronleichnamsVO vom 4. Mai 1993, geändert am 30. Mai 1995: in den Gemeinden der Anlage, nach einer Neugliederung nur im Gemeindeteil",
        source: "https://www.revosax.sachsen.de/vorschrift/4142-FronleichnamsVO",
        municipalities: saxonMunicipalities.sort(),
        districts: [],
        parts: saxonParts,
      },
      {
        name: "Fronleichnam",
        state: "TH",
        region: "EIC",
        basis:
          "§ 10 Abs. 1 ThürFGtG: mangels einer Rechtsverordnung nach § 2 Abs. 2 in den Teilen Thüringens, in denen der Tag 1994 gesetzlicher Feiertag war: im Landkreis Eichsfeld und in den genannten Teilen des Unstrut-Hainich-Kreises und des Wartburgkreises",
        source:
          "https://landesrecht.thueringen.de/perma?j=FeiertG_TH; Merkblatt des Thüringer Innenministeriums zum Fronleichnamstag, http://www.thueringen.de/imperia/md/content/tim/abteilung2/referat21/merkblatt.pdf, archiviert am 6. September 2014: https://web.archive.org/web/20140906085041/http://www.thueringen.de/imperia/md/content/tim/abteilung2/referat21/merkblatt.pdf; Landratsamt Eichsfeld: https://www.kreis-eic.de/buergerservice/gewerbe/feiertagsrecht",
        municipalities: [],
        districts: THUERINGEN_FRONLEICHNAM_DISTRICTS,
        parts: THUERINGEN_FRONLEICHNAM_PLACES,
      },
    ],
  };

  await writeFile(
    new URL("court-seats.json", COURT_DIR),
    `${JSON.stringify(courtSeats, null, 2)}\n`,
  );
  await writeFile(
    new URL("local-holidays.json", COURT_DIR),
    `${JSON.stringify(localHolidays, null, 2)}\n`,
  );
  log.info(
    {
      seats: Object.keys(seats).length,
      bavarian: bavarian.length,
      saxonMunicipalities: saxonMunicipalities.length,
      saxonParts: saxonParts.length,
    },
    "local holidays updated",
  );
  if (unresolved.length > 0) {
    log.warn({ unresolved }, "courts without a municipality; settle them in SEAT_OVERRIDES");
    process.exitCode = 1;
  }
} catch (error) {
  log.error({ err: error }, "could not update the local holidays");
  process.exitCode = 1;
}
