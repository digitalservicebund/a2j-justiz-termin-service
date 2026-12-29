import { render, screen } from "@testing-library/react";
import { createRoutesStub, data, useRouteError } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getSessionUser } from "~/adapters/session/session";
import { NOT_FOUND_TITLE } from "~/components/shared/NotFoundPage";
import { consentCookieHeader } from "~/lib/analytics/consent.server";
import { analyticsMiddleware } from "~/lib/analytics/request-context.server";
import { PAGE_TITLE } from "~/lib/web/page-meta";

import App, { ErrorBoundary, Layout, links, loader, middleware } from "./root";

vi.mock("~/adapters/session/session", () => ({ getSessionUser: vi.fn() }));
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

describe("root layout head", () => {
  it("names both colour schemes before the styles load, and follows the system text size", async () => {
    renderLayout();
    await screen.findByText("content");
    expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute(
      "content",
      "light dark",
    );
    expect(document.querySelector('meta[name="text-scale"]')).toHaveAttribute("content", "scale");
  });
});

describe("root layout Sentry", () => {
  const sentryConfig = {
    dsn: "https://key@o1.ingest.example.com/42",
    environment: "staging",
    release: "abc",
  };

  function renderRootLayout(config: typeof sentryConfig | null) {
    const Stub = createRoutesStub([
      {
        id: "root",
        path: "/",
        loader: () => ({ sentryConfig: config }),
        Component: () => <Layout>content</Layout>,
      },
    ]);
    render(<Stub />);
  }

  it("hands the Sentry configuration to entry.client in a meta tag", async () => {
    renderRootLayout(sentryConfig);
    await screen.findByText("content");
    const content = document.querySelector('meta[name="jts-sentry"]')?.getAttribute("content");
    expect(JSON.parse(content!)).toEqual(sentryConfig);
  });

  it("writes no meta tag when Sentry is off", async () => {
    renderRootLayout(null);
    await screen.findByText("content");
    expect(document.querySelector('meta[name="jts-sentry"]')).toBeNull();
  });
});

describe("root links", () => {
  it("fetches the web app manifest with credentials, so basic auth does not block it", () => {
    expect(links()).toContainEqual(
      expect.objectContaining({ rel: "manifest", crossOrigin: "use-credentials" }),
    );
  });
});

describe("root loader", () => {
  const args = {
    request: new Request("http://localhost:3000/"),
    params: {},
    context: {},
  } as Parameters<typeof loader>[0];

  it("gives a signed-in user the pilot features that are switched on in code", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({
      id: "j1",
      name: "Judge A",
      email: "judge.a@example.com",
      roles: ["richter"],
    });

    expect(await loader(args)).toMatchObject({ pilotFeatures: ["native-date-time"] });
  });

  it("gives a guest the same pilot features", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null);

    expect(await loader(args)).toMatchObject({ user: null, pilotFeatures: ["native-date-time"] });
  });
});

function load(cookie = "") {
  vi.mocked(getSessionUser).mockResolvedValue(null);
  const request = new Request("http://localhost:3000/", { headers: { Cookie: cookie } });
  return loader({ request, params: {}, context: {} } as Parameters<typeof loader>[0]);
}

describe("root middleware", () => {
  it("gives the server events of every route their context", () => {
    expect(middleware).toContain(analyticsMiddleware);
  });
});

describe("root loader for analytics", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("has no answer before the person gave one", async () => {
    expect(await load()).toMatchObject({ analyticsConsent: undefined });
  });

  it.each([true, false])("gives the stored answer %s", async (consent) => {
    const cookie = (await consentCookieHeader(consent)).split(";")[0];

    expect(await load(cookie)).toMatchObject({ analyticsConsent: consent });
  });

  it("turns Sentry off in the browser when it is not configured", async () => {
    expect(await load()).toMatchObject({ sentryConfig: null });
  });

  it("passes the Sentry configuration to the browser", async () => {
    vi.stubEnv("PUBLIC_SENTRY_DSN", "https://key@o1.ingest.example.com/42");
    vi.stubEnv("DEPLOYMENT_ENVIRONMENT", "staging");

    expect(await load()).toMatchObject({
      sentryConfig: { dsn: "https://key@o1.ingest.example.com/42", environment: "staging" },
    });
  });

  it("turns PostHog off in the browser when it is not configured", async () => {
    expect(await load()).toMatchObject({ posthogConfig: null });
  });

  it("passes the PostHog configuration to the browser", async () => {
    vi.stubEnv("PUBLIC_POSTHOG_API_KEY", "phc_test");
    vi.stubEnv("PUBLIC_POSTHOG_API_HOST", "https://posthog.example.com");

    expect(await load()).toMatchObject({
      posthogConfig: { apiKey: "phc_test", apiHost: "https://posthog.example.com" },
    });
  });
});

function renderApp(loaderData: { analyticsConsent?: boolean }, handle?: unknown) {
  const Stub = createRoutesStub([
    {
      id: "root",
      path: "/",
      loader: () => loaderData,
      Component: App,
      children: [{ index: true, handle, Component: () => <p>content</p> }],
    },
  ]);
  render(<Stub />);
}

describe("root cookie banner", () => {
  it("asks for consent while the person has not answered", async () => {
    renderApp({});

    await screen.findByText("content");
    expect(screen.getByRole("button", { name: "Zustimmen" })).toBeInTheDocument();
  });

  it("stays away from a route that hides it", async () => {
    renderApp({}, { hideCookieBanner: true });

    await screen.findByText("content");
    expect(screen.queryByRole("button", { name: "Zustimmen" })).not.toBeInTheDocument();
  });

  it.each([true, false])("is gone once the person answered %s", async (analyticsConsent) => {
    renderApp({ analyticsConsent });

    await screen.findByText("content");
    expect(screen.queryByRole("button", { name: "Zustimmen" })).not.toBeInTheDocument();
  });
});
