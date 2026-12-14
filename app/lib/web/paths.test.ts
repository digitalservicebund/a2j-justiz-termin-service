import { describe, expect, it } from "vitest";

import {
  appointmentPath,
  appointmentUrl,
  confirmDraftPath,
  confirmSelectionPath,
  createdPath,
  draftPath,
  kitchenSinkEmailPath,
  NEW_ITEM,
  newAppointmentUrl,
  participantPath,
  newParticipantPath,
  adminDomainPath,
  adminUserPath,
  reviewFilterPath,
  selectedPath,
  selectPath,
  selectUrl,
  startTimePath,
  slotPath,
  smallerWindowPagePath,
  surveyPath,
  surveyResultPath,
  surveySummaryPath,
  surveyUrl,
} from "./paths.ts";

describe("selectUrl", () => {
  it("builds the full link to choosing the Termin below the base path, with an encoded id", () => {
    expect(selectUrl("https://example.com", "a/1")).toBe(
      "https://example.com/verhandlungstermin-finder/overview/a%2F1/select",
    );
  });
});

describe("appointment paths", () => {
  it("builds the pages of a Terminanfrage with an encoded id", () => {
    expect(appointmentPath("a/1")).toBe("/overview/a%2F1");
    expect(confirmDraftPath("a/1")).toBe("/overview/a%2F1/confirm");
    expect(createdPath("a/1")).toBe("/overview/a%2F1/created");
    expect(selectedPath("a/1")).toBe("/overview/a%2F1/selected");
  });

  it("continues a draft in the form", () => {
    expect(draftPath("a/1")).toBe("/overview/new?entwurf=a%2F1");
  });

  it("builds the pages of a slot and a person, new or existing", () => {
    expect(slotPath("a1", NEW_ITEM)).toBe("/overview/a1/zeitfenster/neu");
    expect(slotPath("a1", "s/1")).toBe("/overview/a1/zeitfenster/s%2F1");
    expect(slotPath("a1", NEW_ITEM, "s/1")).toBe("/overview/a1/zeitfenster/neu?kopie=s%2F1");
    expect(participantPath("a1", NEW_ITEM)).toBe("/overview/a1/verfahrensbeteiligte/neu");
    expect(participantPath("a1", "p/1")).toBe("/overview/a1/verfahrensbeteiligte/p%2F1");
    expect(newParticipantPath("a/1", "safe-id")).toBe(
      "/overview/a%2F1/verfahrensbeteiligte/neu?mit=safe-id",
    );
    expect(newParticipantPath("a1", "e-mail")).toBe(
      "/overview/a1/verfahrensbeteiligte/neu?mit=e-mail",
    );
  });

  it("escapes the user and the domain of the administration pages", () => {
    expect(adminUserPath("u/1")).toBe("/admin/users/u%2F1");
    expect(adminDomainPath("court-x.example.com")).toBe("/admin/domains/court-x.example.com");
  });

  it("carries the choice of a Termin in the query", () => {
    expect(selectPath("a1")).toBe("/overview/a1/select");
    expect(selectPath("a1", "fenster=w1")).toBe("/overview/a1/select?fenster=w1");
    expect(selectPath("a1", "")).toBe("/overview/a1/select?");
    expect(confirmSelectionPath("a1", "fenster=w1")).toBe("/overview/a1/select/confirm?fenster=w1");
    expect(reviewFilterPath("a1")).toBe("/overview/a1/select/filter");
    expect(reviewFilterPath("a1", "zeit=vormittags")).toBe(
      "/overview/a1/select/filter?zeit=vormittags",
    );
    expect(startTimePath("a1", "fenster=w1")).toBe("/overview/a1/select/startzeit?fenster=w1");
  });

  it("builds the full link of a Terminanfrage below the base path", () => {
    expect(appointmentUrl("https://example.com", "a/1")).toBe(
      "https://example.com/verhandlungstermin-finder/overview/a%2F1",
    );
  });

  it("builds the path of an e-mail preview in the kitchen sink", () => {
    expect(kitchenSinkEmailPath("mail/a", "b c")).toBe("/kitchen-sink/e-mail/mail%2Fa/b%20c");
  });

  it("builds the full link of a new Terminanfrage below the base path", () => {
    expect(newAppointmentUrl("https://example.com")).toBe(
      "https://example.com/verhandlungstermin-finder/overview/new",
    );
  });
});

describe("survey paths", () => {
  it("builds survey paths with an encoded token", () => {
    expect(surveyPath("a/b")).toBe("/anfrage/a%2Fb");
    expect(surveyPath("a1", "name=Guest+C")).toBe("/anfrage/a1?name=Guest+C");
    expect(surveyPath("a1", "")).toBe("/anfrage/a1?");
  });

  it("builds the pages of a survey", () => {
    expect(smallerWindowPagePath("a/b", "angebot=o1")).toBe(
      "/anfrage/a%2Fb/zeitfenster?angebot=o1",
    );
    expect(surveySummaryPath("a/b", "keines=1")).toBe("/anfrage/a%2Fb/zusammenfassung?keines=1");
    expect(surveyResultPath("a/b", "p/1")).toBe(
      "/anfrage/a%2Fb/naechste-schritte?teilnehmer=p%2F1",
    );
  });

  it("builds the full survey link below the base path", () => {
    expect(surveyUrl("https://example.com", "a/b")).toBe(
      "https://example.com/verhandlungstermin-finder/anfrage/a%2Fb",
    );
  });
});
