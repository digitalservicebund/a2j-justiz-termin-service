// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import { readTerminanfrageSummary } from "~/adapters/appointments/summary.server";
import { requireRole } from "~/adapters/session/session";
import type { TerminanfrageSummary } from "~/core/domain/terminanfrage-summary";
import type { AuthUser } from "~/core/domain/user";
import { renderTerminanfrageSummaryPdf } from "~/lib/pdf/terminanfrage-summary-pdf";
import { complexSummary } from "~/lib/pdf/terminanfrage-summary-pdf.fixtures";

import { loader, summaryPdfFileName, summaryStatusText } from "./summary-pdf";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/summary.server", () => ({ readTerminanfrageSummary: vi.fn() }));
vi.mock("~/lib/pdf/terminanfrage-summary-pdf", () => ({ renderTerminanfrageSummaryPdf: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

// 14:30 in Berlin.
const now = Temporal.Instant.from("2026-12-18T13:30:00Z");

const download = () =>
  callLoader(loader, {
    request: new Request("http://localhost:3000/overview/a1/zusammenfassung.pdf"),
    params: { appointmentId: "a1" },
  });

describe("summary PDF route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: now.epochMilliseconds });
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(readTerminanfrageSummary).mockResolvedValue(complexSummary);
    vi.mocked(renderTerminanfrageSummaryPdf).mockResolvedValue(Buffer.from("%PDF-test"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends the judge's own Terminanfrage as a PDF to download, never cached", async () => {
    const outcome = await download();

    expect(outcome).toMatchObject({ thrown: false, status: 200 });
    expect(outcome.headers.get("Content-Type")).toBe("application/pdf");
    expect(outcome.headers.get("Content-Disposition")).toBe(
      'attachment; filename="Terminanfrage-12-C-345-26-Ue-2026-12-18-14-30.pdf"',
    );
    expect(outcome.headers.get("Cache-Control")).toBe("no-store");
    expect(requireRole).toHaveBeenCalledWith(expect.any(Request), "richter");
    expect(readTerminanfrageSummary).toHaveBeenCalledWith({ db: true }, "1", "a1");
    expect(renderTerminanfrageSummaryPdf).toHaveBeenCalledWith(complexSummary, {
      now,
      statusText: "Vergangener Termin",
    });
  });

  it("answers 404 for a draft, an unknown Terminanfrage and one of another judge", async () => {
    vi.mocked(readTerminanfrageSummary).mockResolvedValue(undefined);

    expect(await download()).toMatchObject({ thrown: true, status: 404 });
    expect(renderTerminanfrageSummaryPdf).not.toHaveBeenCalled();
  });
});

describe("summaryPdfFileName", () => {
  it("names the Aktenzeichen and the Berlin time of the download, without special characters", () => {
    expect(summaryPdfFileName("12 C 345/26 (Ü)", now)).toBe(
      "Terminanfrage-12-C-345-26-Ue-2026-12-18-14-30.pdf",
    );
    expect(summaryPdfFileName("§ 1 Straße", Temporal.Instant.from("2026-07-01T06:05:00Z"))).toBe(
      "Terminanfrage-1-Strasse-2026-07-01-08-05.pdf",
    );
  });
});

describe("summaryStatusText", () => {
  const answeredAt = Temporal.Instant.from("2026-10-01T08:00:00Z");
  const open: TerminanfrageSummary = {
    ...complexSummary,
    status: "open",
    confirmed: null,
    responseDeadline: Temporal.PlainDate.from("2026-10-12"),
  };
  const before = Temporal.Instant.from("2026-10-12T12:00:00Z");
  const after = Temporal.Instant.from("2026-10-13T12:00:00Z");

  it("names the state as the overview does", () => {
    expect(summaryStatusText(open, before)).toBe("Offen für Rückmeldungen");
    expect(summaryStatusText(open, after)).toBe("Rückmeldedatum erreicht");
    expect(
      summaryStatusText(
        { ...open, guests: open.guests.map((guest) => ({ ...guest, answeredAt })) },
        after,
      ),
    ).toBe("Alle haben ihre Verfügbarkeiten angegeben");
    expect(summaryStatusText(complexSummary, before)).toBe("Bestätigter Termin");
    expect(summaryStatusText(complexSummary, now)).toBe("Vergangener Termin");
  });
});
