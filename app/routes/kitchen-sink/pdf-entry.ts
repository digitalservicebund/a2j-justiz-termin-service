import type { DesignStatus } from "./entry";

// The kitchen sink also shows every PDF the app makes, rendered with fixture data, so that a
// designer can review it. Each PDF that has an entry keeps it next to its renderer as
// `<renderer>.kitchen-sink.server.ts`, and pdf-entries.server.ts lists them. The renderers use Node
// APIs, so the entries are server modules, and the preview is a resource route that shows the PDF
// in the browser.

export type KitchenSinkPdfState = {
  title: string;
  // The Figma node of this variant. Without it, the entry's node applies.
  figma?: string;
  status: DesignStatus;
  // Renders the PDF with fixture data.
  render: () => Promise<Buffer>;
};

export type KitchenSinkPdfEntry = {
  // The URL segment of the entry in the kitchen sink.
  id: string;
  title: string;
  // Who gets the PDF and when, in a few words.
  madeWhen: string;
  // The Figma node of the PDF, for variants without a node of their own.
  figma?: string;
  states: Record<string, KitchenSinkPdfState>;
};

// What the index shows of a PDF entry: everything but the rendering.
export type KitchenSinkPdfSummary = Omit<KitchenSinkPdfEntry, "states"> & {
  states: Array<{ id: string; title: string; status: DesignStatus; figma?: string }>;
};

export function summarizePdfEntry(entry: KitchenSinkPdfEntry): KitchenSinkPdfSummary {
  return {
    ...entry,
    states: Object.entries(entry.states).map(([id, state]) => ({
      id,
      title: state.title,
      status: state.status,
      figma: state.figma ?? entry.figma,
    })),
  };
}
