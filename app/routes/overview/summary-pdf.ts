import type { LoaderFunctionArgs } from "react-router";

import { readTerminanfrageSummary } from "~/adapters/appointments/summary.server";
import { requireRole } from "~/adapters/session/session";
import { allListedAnswered, type TerminanfrageSummary } from "~/core/domain/terminanfrage-summary";
import { formatFileTimestamp } from "~/core/domain/time/format";
import { getDb } from "~/database/database";
import { appointmentIdOf } from "~/lib/auth/appointment-guard.server";
import { renderTerminanfrageSummaryPdf } from "~/lib/pdf/terminanfrage-summary-pdf";
import { fileName } from "~/lib/web/file-name";
import { notFound } from "~/lib/web/responses";

import { overviewState, overviewStateLabels } from "./status";

// "Terminanfrage-12-C-345-26-Ue-2026-10-20-14-30.pdf": the Aktenzeichen and when it was downloaded,
// so that several downloads of a case sort by time in the case file.
export const summaryPdfFileName = (aktenzeichen: string, now: Temporal.Instant) =>
  fileName(["Terminanfrage", aktenzeichen, formatFileTimestamp(now)], "pdf");

// Where the Terminanfrage stands at `now`, in the words of the overview.
export const summaryStatusText = (summary: TerminanfrageSummary, now: Temporal.Instant) =>
  overviewStateLabels[
    overviewState(
      {
        status: summary.status,
        confirmedSlot: summary.confirmed,
        responseDeadline: summary.responseDeadline,
        allAnswered: allListedAnswered(summary.guests),
      },
      now,
    )
  ];

// The Zusammenfassung of the judge's own published Terminanfrage as a PDF, worked out as it stands
// now. Drafts have none, and unknown Terminanfragen and those of other judges are not found alike.
// It names the guests and how to reach them, so it is never cached.
export async function loader({
  request,
  params,
}: Pick<LoaderFunctionArgs, "request" | "params">): Promise<Response> {
  const user = await requireRole(request, "richter");
  const summary = await readTerminanfrageSummary(getDb(), user.id, appointmentIdOf(params));
  if (!summary) throw notFound();

  const now = Temporal.Now.instant();
  const pdf = await renderTerminanfrageSummaryPdf(summary, {
    now,
    statusText: summaryStatusText(summary, now),
  });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${summaryPdfFileName(summary.aktenzeichen, now)}"`,
      "Cache-Control": "no-store",
    },
  });
}
