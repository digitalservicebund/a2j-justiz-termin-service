// @vitest-environment node
import { describe, expect, it } from "vitest";
import { callLoader } from "~tests/route";

import { loader } from "./email";
import { kitchenSinkEmailEntries } from "./email-entries.server";
import { emailPreviewHtml, summarizeEmailEntry } from "./email-entry";

const preview = (entryId: string, stateId: string) =>
  callLoader(loader, { params: { entryId, stateId } });

describe("e-mail preview", () => {
  it("renders the template as an HTML page, with the logo inline", async () => {
    const response = loader({
      params: { entryId: "terminanfrage-abgeschlossen", stateId: "alle-geantwortet" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    const html = await response.text();
    expect(html).toContain("Alle haben ihre Verfügbarkeiten angegeben.");
    expect(html).toContain("Court X");
    expect(html).toContain('src="data:image/png;base64,');
    expect(html).not.toContain("cid:");
  });

  it.each([
    ["gibt-es-nicht", "alle-geantwortet"],
    ["terminanfrage-abgeschlossen", "gibt-es-nicht"],
  ])("answers 404 for an unknown e-mail or variant: %s/%s", async (entryId, stateId) => {
    expect(await preview(entryId, stateId)).toMatchObject({ thrown: true, status: 404 });
  });

  it("leaves images that are not attached inline as they are", () => {
    expect(
      emailPreviewHtml({
        subject: "",
        html: '<img src="cid:other">',
        attachments: [{ filename: "terminanfrage.ics", content: "BEGIN:VCALENDAR" }],
      }),
    ).toBe('<img src="cid:other">');
  });
});

describe("e-mail entries", () => {
  const states = kitchenSinkEmailEntries.flatMap((entry) =>
    Object.entries(entry.states).map(([stateId, state]) => ({ entry, stateId, state })),
  );

  it.each(states.map(({ entry, stateId, state }) => [`${entry.id}/${stateId}`, state]))(
    "%s renders with fixture data only",
    (_, state) => {
      const { subject, html } = state.render();
      expect(subject).not.toBe("");
      expect(html).not.toContain("Amtsgericht");
      expect(html).not.toMatch(/@(?!example\.com)[\w.-]+\.[a-z]+/);
    },
  );

  it("summarizes an entry with the subject of each variant", () => {
    const [entry] = kitchenSinkEmailEntries;
    const summary = summarizeEmailEntry(entry!);
    expect(summary.states.map(({ id, subject }) => ({ id, subject }))).toEqual([
      {
        id: "alle-geantwortet",
        subject: "Alle Verfahrensbeteiligten haben ihre Verfügbarkeiten angegeben. 574 C 65412/26.",
      },
      {
        id: "kein-zeitfenster",
        subject: "Kein Zeitfenster passt allen Verfahrensbeteiligten. 574 C 65412/26.",
      },
    ]);
    expect(summary.states[0]).toMatchObject({
      figma: expect.stringContaining("node-id=2874-128446"),
      status: { kind: "differs" },
    });
    expect(summary.states[1]).toMatchObject({ status: { kind: "needs-design" } });
    expect(summary.states[1]?.figma).toBeUndefined();
  });
});
