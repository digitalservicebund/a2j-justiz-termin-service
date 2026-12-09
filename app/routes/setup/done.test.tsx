import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { callLoader } from "~tests/route";

import { requireRole } from "~/adapters/session/session";

import SetupDone, { loader } from "./done";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));

const judge = {
  id: "j1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter" as const],
};

describe("setup: done", () => {
  it("requires the richter role", async () => {
    vi.mocked(requireRole).mockRejectedValueOnce(new Response("Forbidden", { status: 403 }));

    expect(
      await callLoader(loader, {
        request: new Request("http://localhost/einrichtung/abgeschlossen"),
      }),
    ).toMatchObject({ thrown: true, status: 403 });
    expect(requireRole).toHaveBeenCalledWith(expect.any(Request), "richter");
  });

  it("says the setup is done, where to change it, and leads to the overview", async () => {
    vi.mocked(requireRole).mockResolvedValue(judge);
    const Stub = createRoutesStub([
      { path: "/einrichtung/abgeschlossen", Component: SetupDone, loader },
    ]);
    render(<Stub initialEntries={["/einrichtung/abgeschlossen"]} />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Einrichtung abgeschlossen." }),
    ).toBeVisible();
    expect(screen.getByText("Ihre Angaben können Sie in den Einstellungen ändern.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Zur Übersicht" })).toHaveAttribute(
      "href",
      "/overview",
    );
    const nav = screen.getByRole("navigation", { name: "Bereiche" });
    expect(within(nav).getByRole("link", { name: "Einstellungen" })).toBeVisible();
  });
});
