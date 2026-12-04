import type { Attachment } from "nodemailer/lib/mailer/index.js";

import type { DesignStatus } from "./entry";

// The kitchen sink also shows every e-mail of the app in each of its variants, rendered from its
// template with fixture data, so that a designer can compare it with Figma. Each e-mail that has an
// entry keeps it next to its template as `<template>.kitchen-sink.server.ts`, and
// email-entries.server.ts lists them. Templates use Node APIs, so the entries are server modules:
// the index gets their titles and statuses from its loader, and the preview is a resource route.

// A mail as the templates render it.
export type RenderedEmail = { subject: string; html: string; attachments: Attachment[] };

export type KitchenSinkEmailState = {
  title: string;
  // The Figma node of this variant. Without it, the entry's node applies.
  figma?: string;
  status: DesignStatus;
  // Renders the template with fixture data.
  render: () => RenderedEmail;
};

export type KitchenSinkEmailEntry = {
  // The URL segment of the entry in the kitchen sink.
  id: string;
  title: string;
  // When the app sends the mail, in a few words.
  sentWhen: string;
  // The Figma node of the mail, for variants without a node of their own.
  figma?: string;
  states: Record<string, KitchenSinkEmailState>;
};

// What the index shows of an e-mail entry: everything but the rendering, with each subject.
export type KitchenSinkEmailSummary = Omit<KitchenSinkEmailEntry, "states"> & {
  states: Array<{
    id: string;
    title: string;
    subject: string;
    status: DesignStatus;
    figma?: string;
  }>;
};

export function summarizeEmailEntry(entry: KitchenSinkEmailEntry): KitchenSinkEmailSummary {
  return {
    ...entry,
    states: Object.entries(entry.states).map(([id, state]) => ({
      id,
      title: state.title,
      subject: state.render().subject,
      status: state.status,
      figma: state.figma ?? entry.figma,
    })),
  };
}

// The HTML of the mail for the browser: images that the mail attaches inline (cid:) become data
// URLs, as mail clients show them.
export function emailPreviewHtml({ html, attachments }: RenderedEmail): string {
  return attachments.reduce((page, { cid, content, contentType }) => {
    if (!cid || !Buffer.isBuffer(content)) return page;
    const dataUrl = `data:${contentType ?? "application/octet-stream"};base64,${content.toString("base64")}`;
    return page.replaceAll(`cid:${cid}`, dataUrl);
  }, html);
}
