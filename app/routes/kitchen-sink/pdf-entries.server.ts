import { terminanfrageSummaryPdfEntry } from "~/lib/pdf/terminanfrage-summary-pdf.kitchen-sink.server";

import type { KitchenSinkPdfEntry, KitchenSinkPdfState } from "./pdf-entry";

// Every PDF entry of the kitchen sink, in the order the index lists them. Add a PDF's entry here.
export const kitchenSinkPdfEntries: readonly KitchenSinkPdfEntry[] = [terminanfrageSummaryPdfEntry];

export function findKitchenSinkPdf(
  entryId: string | undefined,
  stateId: string | undefined,
): KitchenSinkPdfState | undefined {
  const entry = kitchenSinkPdfEntries.find(({ id }) => id === entryId);
  return entry && stateId !== undefined ? entry.states[stateId] : undefined;
}
