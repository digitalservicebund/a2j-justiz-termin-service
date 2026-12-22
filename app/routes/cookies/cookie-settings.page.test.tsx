import { render, screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import CookieSettings, { CONSENT_MISSING } from "./cookie-settings";

type LoaderData = { consent: boolean | undefined; saved: boolean };

function renderPage(loaderData: LoaderData, actionData?: { error: string }) {
  const Stub = createRoutesStub([
    {
      path: "/cookie-einstellungen",
      Component: CookieSettings,
      loader: () => loaderData,
      action: () => actionData,
    },
  ]);
  render(<Stub initialEntries={["/cookie-einstellungen"]} />);
}

describe("cookie settings page", () => {
  it("offers yes and no, with nothing chosen before the person answers", async () => {
    renderPage({ consent: undefined, saved: false });

    expect(await screen.findByRole("radio", { name: "Ja" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Nein" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Speichern" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the stored answer", async () => {
    renderPage({ consent: false, saved: false });

    expect(await screen.findByRole("radio", { name: "Nein" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Ja" })).not.toBeChecked();
  });

  it("confirms that the answer was saved", async () => {
    renderPage({ consent: true, saved: true });

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Ja" })).toBeChecked();
  });

  it("names the missing answer at the question", async () => {
    renderPage({ consent: undefined, saved: false }, { error: CONSENT_MISSING });

    const yes = await screen.findByRole("radio", { name: "Ja" });
    yes.closest("form")?.requestSubmit();

    expect(await screen.findByText(CONSENT_MISSING)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /Nutzung analysieren/ })).toHaveAccessibleDescription(
      CONSENT_MISSING,
    );
  });
});
