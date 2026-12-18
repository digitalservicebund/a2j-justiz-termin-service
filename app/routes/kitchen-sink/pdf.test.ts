// @vitest-environment node
import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { callLoader } from "~tests/route";

import { loader } from "./pdf";
import { kitchenSinkPdfEntries } from "./pdf-entries.server";
import { summarizePdfEntry } from "./pdf-entry";

const preview = (entryId: string, stateId: string) =>
  callLoader(loader, { params: { entryId, stateId } });

describe("PDF preview", () => {
  it("shows the PDF in the browser instead of downloading it", async () => {
    const response = await loader({
      params: { entryId: "zusammenfassung", stateId: "alle-faelle" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Content-Disposition")).toBe("inline");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  });

  it.each([
    ["gibt-es-nicht", "alle-faelle"],
    ["zusammenfassung", "gibt-es-nicht"],
  ])("answers 404 for an unknown PDF or variant: %s/%s", async (entryId, stateId) => {
    expect(await preview(entryId, stateId)).toMatchObject({ thrown: true, status: 404 });
  });
});

describe("PDF entries", () => {
  const states = kitchenSinkPdfEntries.flatMap((entry) =>
    Object.entries(entry.states).map(([stateId, state]) => ({ entry, stateId, state })),
  );

  it.each(states.map(({ entry, stateId, state }) => [`${entry.id}/${stateId}`, state]))(
    "%s renders with fixture data only",
    async (_, state) => {
      const doc = await getDocumentProxy(new Uint8Array(await state.render()));
      const { text } = await extractText(doc, { mergePages: true });
      expect(text).not.toContain("Amtsgericht");
      expect(text).not.toMatch(/@(?!example\.com)[\w.-]+\.[a-z]+/);
    },
  );

  it("summarizes an entry without rendering it", () => {
    const [entry] = kitchenSinkPdfEntries;
    expect(summarizePdfEntry(entry!)).toMatchObject({
      id: "zusammenfassung",
      states: [{ id: "alle-faelle", status: { kind: "needs-design" } }],
    });
  });
});
