import { render, screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callAction, callLoader } from "~tests/route";

import KitchenSinkState, { action, loader } from "./state";

// The real pages render here, so their server-side imports must not open connections.
vi.mock("~/adapters/session/session", () => ({}));
vi.mock("~/adapters/users/users.server", () => ({}));
vi.mock("~/adapters/appointments/appointments.server", () => ({}));
vi.mock("~/adapters/appointments/calendar-feed.server", () => ({}));
vi.mock("~/adapters/appointments/survey.server", () => ({}));
vi.mock("~/database/database", () => ({}));
vi.mock("~/lib/auth/auth.server", () => ({}));
vi.mock("~/lib/auth/survey-guard.server", () => ({}));
vi.mock("~/lib/infra/logging", async () => (await import("~tests/logging")).loggingMock());

const args = (entryId: string, stateId: string) => ({ params: { entryId, stateId } });

async function renderState(entryId: string, stateId: string) {
  const Stub = createRoutesStub([
    { path: "/kitchen-sink/:entryId/:stateId", Component: KitchenSinkState, loader, action },
  ]);
  render(<Stub initialEntries={[`/kitchen-sink/${entryId}/${stateId}`]} />);
  return screen.findByRole("heading", { level: 1 });
}

describe("kitchen-sink state", () => {
  beforeEach(() => {
    vi.stubEnv("KITCHEN_SINK_ENABLED", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("answers 404 when the kitchen sink is off", async () => {
    vi.stubEnv("KITCHEN_SINK_ENABLED", "");
    expect(await callLoader(loader, args("startseite", "abgemeldet"))).toMatchObject({
      thrown: true,
      status: 404,
    });
    expect(await callAction(action, args("startseite", "abgemeldet"))).toMatchObject({
      thrown: true,
      status: 404,
    });
  });

  it("answers 404 for an unknown entry or state", async () => {
    expect(await callLoader(loader, args("unbekannt", "abgemeldet"))).toMatchObject({
      thrown: true,
      status: 404,
    });
    expect(await callLoader(loader, args("startseite", "unbekannt"))).toMatchObject({
      thrown: true,
      status: 404,
    });
    expect(await callAction(action, args("startseite", "unbekannt"))).toMatchObject({
      thrown: true,
      status: 404,
    });
  });

  it("answers a known state", async () => {
    expect(await callLoader(loader, args("startseite", "abgemeldet"))).toMatchObject({
      thrown: false,
      status: 200,
    });
  });

  it("sends a submitted form back to the same state without saving anything", async () => {
    expect(await callAction(action, args("startseite", "link-gesendet"))).toMatchObject({
      status: 302,
      location: "/kitchen-sink/startseite/link-gesendet",
    });
  });

  it("renders the page with the state's loader data", async () => {
    await renderState("uebersicht", "leer");
    expect(screen.getByRole("cell", { name: "Sie haben keine Terminumfrage." })).toBeVisible();
  });

  it("renders the page with the state's action data", async () => {
    await renderState("startseite", "link-gesendet");
    expect(screen.getByText(/Ihr Anmelde-Link wurde versendet/)).toBeVisible();
  });

  it("renders a validation error from the state's action data", async () => {
    await renderState("startseite", "ungueltige-adresse");
    expect(screen.getByText("Bitte geben Sie eine gültige E‑Mail-Adresse ein.")).toBeVisible();
  });

  it("renders the page without action data when the state has none", async () => {
    await renderState("startseite", "abgemeldet");
    expect(screen.queryByText(/Ihr Anmelde-Link wurde versendet/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anmelden" })).toBeVisible();
  });
});
