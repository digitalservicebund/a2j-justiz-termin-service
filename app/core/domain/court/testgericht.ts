// The court of the pilot, which every administrator and every account without a real court gets.
// Apart from court.ts, so the browser can use it without loading the code list.
// Its code has a hyphen, which no code of GDS.Gerichte has, so the two cannot clash. The first
// letter F places it in Berlin, for its group and its public holidays (see holidays.server.ts).
export const TESTGERICHT = { code: "F-TEST", name: "Testgericht" } as const;
