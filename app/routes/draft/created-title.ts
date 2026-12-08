const WORDS = [
  "",
  "eine",
  "zwei",
  "drei",
  "vier",
  "fünf",
  "sechs",
  "sieben",
  "acht",
  "neun",
  "zehn",
  "elf",
  "zwölf",
];

// Small numbers as words, as in running text; larger ones as digits.
const count = (n: number) => WORDS[n] ?? String(n);

// The first group names the people; a second group after "und" only counts them.
const people = (n: number) =>
  n === 1 ? "eine verfahrensbeteiligte Person wurde" : `${count(n)} Verfahrensbeteiligte wurden`;

function invited(email: number, erv: number): string {
  if (email > 0 && erv > 0) return `${people(email)} per E-Mail und ${count(erv)} über das ERV`;
  if (email > 0) return `${people(email)} per E-Mail`;
  return `${people(erv)} über das ERV`;
}

// The banner on top of the next steps, with how many guests the app invited by e-mail and through
// the ERV. Without invitations it only confirms the Terminanfrage.
export function createdTitle({ email, erv }: { email: number; erv: number }): string {
  if (email === 0 && erv === 0) return "Sie haben die Terminanfrage erstellt.";
  return `Sie haben die Terminanfrage erstellt und ${invited(email, erv)} eingeladen.`;
}
