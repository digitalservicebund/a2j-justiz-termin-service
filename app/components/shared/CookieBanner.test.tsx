import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { createRoutesStub, data } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { CookieBanner } from "./CookieBanner";

function renderBanner(action = vi.fn<() => unknown>(() => ({ saved: true }))) {
  const Stub = createRoutesStub([
    { path: "/anfrage/:token", Component: CookieBanner },
    { path: "/cookie-einstellungen", action, Component: () => null },
  ]);
  render(<Stub initialEntries={["/anfrage/token-1?teilnehmer=p1"]} />);
  return action;
}

async function sentForm(action: ReturnType<typeof vi.fn>) {
  await vi.waitFor(() => expect(action).toHaveBeenCalled());
  const [{ request }] = action.mock.calls[0] as [{ request: Request }];
  return request.formData();
}

// The banner above a page, as the root renders it. Returns what the root does once the person
// answered: it stops rendering the banner.
function renderBannerAbove(content: ReactNode) {
  let setShown: ((shown: boolean) => void) | undefined;
  function Page() {
    const [shown, setShownState] = useState(true);
    setShown = setShownState;
    return (
      <>
        {shown && <CookieBanner />}
        <main tabIndex={-1}>{content}</main>
      </>
    );
  }
  const Stub = createRoutesStub([{ path: "/", Component: Page }]);
  render(<Stub />);
  return () => act(() => setShown?.(false));
}

describe("CookieBanner", () => {
  it("asks for consent and links to the cookie settings", () => {
    renderBanner();

    expect(screen.getByRole("region", { name: /Nutzung analysieren/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cookie-Einstellungen" })).toHaveAttribute(
      "href",
      "/cookie-einstellungen",
    );
  });

  it("posts to the cookie settings, so it works without JavaScript", () => {
    renderBanner();

    const form = screen.getByRole("button", { name: "Ablehnen" }).closest("form");
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/cookie-einstellungen");
  });

  it.each([
    ["Zustimmen", "true"],
    ["Ablehnen", "false"],
  ])("sends %s with the current page and the sign that JavaScript runs", async (name, consent) => {
    const action = renderBanner();

    await userEvent.click(screen.getByRole("button", { name }));

    const form = await sentForm(action);
    expect(form.get("consent")).toBe(consent);
    expect(form.get("returnTo")).toBe("/anfrage/token-1?teilnehmer=p1");
    expect(form.get("js")).toBe("1");
  });

  it("says when the answer was not saved and can be answered again", async () => {
    const action = renderBanner(
      vi.fn<() => unknown>(() => data({ error: "Nicht gespeichert" }, { status: 503 })),
    );

    await userEvent.click(screen.getByRole("button", { name: "Ablehnen" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Nicht gespeichert");
    await userEvent.click(screen.getByRole("button", { name: "Ablehnen" }));
    await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(2));
  });

  it("hands the focus to the page when it disappears while in focus", () => {
    const hideBanner = renderBannerAbove(<p>content</p>);

    screen.getByRole("button", { name: "Zustimmen" }).focus();
    hideBanner();

    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("leaves the focus alone when it was elsewhere", () => {
    const hideBanner = renderBannerAbove(<button type="button">Weiter</button>);

    screen.getByRole("button", { name: "Weiter" }).focus();
    hideBanner();

    expect(screen.getByRole("button", { name: "Weiter" })).toHaveFocus();
  });
});
