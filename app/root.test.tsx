import { render, screen } from "@testing-library/react";
import { createRoutesStub, data, useRouteError } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { getSessionUser } from "~/adapters/session/session";
import { listPilotFeatures } from "~/adapters/users/pilot-features.server";
import { NOT_FOUND_TITLE } from "~/components/shared/NotFoundPage";
import { PAGE_TITLE } from "~/lib/web/page-meta";

import { ErrorBoundary, Layout, loader } from "./root";

vi.mock("~/adapters/session/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("~/adapters/users/pilot-features.server", () => ({ listPilotFeatures: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));
vi.mock("~/lib/infra/env", () => ({ requireEnv: () => "http://localhost:3000" }));

// The router hands the thrown value to the boundary; the stub does the same through the hook.
function Boundary() {
  return <ErrorBoundary error={useRouteError()} params={{}} />;
}

function renderFailing(thrown: () => never) {
  const Stub = createRoutesStub([
    {
      path: "/",
      loader: thrown,
      Component: () => null,
      ErrorBoundary: Boundary,
    },
  ]);
  return render(<Stub />);
}

describe("root error boundary", () => {
  it("shows the not-found page for a 404", async () => {
    renderFailing(() => {
      throw data("Not found", { status: 404 });
    });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Die Terminanfrage konnte nicht gefunden werden",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Error 404")).not.toBeInTheDocument();
  });

  it("keeps the generic error for other statuses", async () => {
    renderFailing(() => {
      throw data("Nope", { status: 403, statusText: "Forbidden" });
    });

    expect(await screen.findByText("Forbidden")).toBeInTheDocument();
    expect(screen.queryByText("404")).not.toBeInTheDocument();
  });

  it("keeps the generic error for an unexpected exception", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderFailing(() => {
      throw new Error("boom");
    });

    // Outside production the message of the exception is shown.
    expect(await screen.findByText("boom")).toBeInTheDocument();
    expect(screen.queryByText("404")).not.toBeInTheDocument();
  });
});

function renderLayout(thrown?: () => never) {
  const Stub = createRoutesStub([
    {
      path: "/",
      loader: thrown,
      Component: () => <Layout>content</Layout>,
      ErrorBoundary: () => <Layout>content</Layout>,
    },
  ]);
  render(<Stub />);
}

describe("root layout title", () => {
  it("names the survey in the title of a 404", async () => {
    renderLayout(() => {
      throw data("Not found", { status: 404 });
    });
    await screen.findByText("content");
    expect(document.title).toBe(NOT_FOUND_TITLE);
  });

  it("keeps the service title otherwise", async () => {
    renderLayout();
    await screen.findByText("content");
    expect(document.title).toBe(PAGE_TITLE);
  });
});

describe("root loader", () => {
  const args = {
    request: new Request("http://localhost:3000/"),
    params: {},
    context: {},
  } as Parameters<typeof loader>[0];

  it("loads the pilot features of the signed-in user", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({
      id: "j1",
      name: "Judge A",
      email: "judge.a@example.com",
      roles: ["richter"],
    });
    vi.mocked(listPilotFeatures).mockResolvedValue(["native-date-time"]);

    expect(await loader(args)).toMatchObject({ pilotFeatures: ["native-date-time"] });
    expect(listPilotFeatures).toHaveBeenCalledWith({ db: true }, "j1");
  });

  it("gives a guest the default features, without asking the database", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null);
    vi.mocked(listPilotFeatures).mockClear();

    expect(await loader(args)).toMatchObject({ user: null, pilotFeatures: ["native-date-time"] });
    expect(listPilotFeatures).not.toHaveBeenCalled();
  });
});
