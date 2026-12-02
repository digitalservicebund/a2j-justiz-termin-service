// What a code of GDS.Gerichte and its name say about the office, without the code list itself, so
// that scripts can use it too.

// The list keeps a court that was closed, with this prefix, so a stored code always has a name.
export const DISSOLVED_PREFIX = "aufgelöst-";
const TEST_PREFIX = "ZZ Test";

// The last letter of a code says what kind of office it is. Judges do not hold hearings at a
// Staatsanwaltschaft or a Grundbuchamt.
const NOT_A_COURT = new Set(["S", "G"]);

// Whether a judge may choose the entry: it is still open, not a test entry, and a court.
export const isPickable = (code: string, name: string) =>
  !name.startsWith(DISSOLVED_PREFIX) &&
  !name.startsWith(TEST_PREFIX) &&
  !NOT_A_COURT.has(code.slice(-1));
