// First: before any module defines a Zod schema (see the module).
import "~/lib/web/zod-jitless";
import FiraSansMedium from "@kern-ux/native/dist/fonts/fira-sans/FiraSans-Medium.woff2?url";
import FiraSansRegular from "@kern-ux/native/dist/fonts/fira-sans/FiraSans-Regular.woff2?url";
import FiraSansSemiBold from "@kern-ux/native/dist/fonts/fira-sans/FiraSans-SemiBold.woff2?url";
import type { ReactNode } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  useMatches,
  useRouteError,
  useRouteLoaderData,
} from "react-router";
import temporalPolyfill from "temporal-polyfill-script?url";

import { getSessionUser } from "~/adapters/session/session";
import { AppShell } from "~/components/shared/AppShell";
import { CookieBanner } from "~/components/shared/CookieBanner";
import { DefaultPage } from "~/components/shared/DefaultPage";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { NOT_FOUND_TITLE, NotFoundPage } from "~/components/shared/NotFoundPage";
import { enabledPilotFeatures } from "~/core/domain/pilot-feature";
import { getPosthogConfig } from "~/lib/analytics/config";
import { getConsent } from "~/lib/analytics/consent.server";
import { analyticsMiddleware } from "~/lib/analytics/request-context.server";
import { usePosthog } from "~/lib/analytics/use-analytics";
import { requireEnv } from "~/lib/infra/env";
import { getSentryConfig } from "~/lib/infra/sentry";
import { SENTRY_META_NAME } from "~/lib/infra/sentry-events";
import { BASE_PATH } from "~/lib/web/base-path";
import { useNonce } from "~/lib/web/csp-nonce";
import { PAGE_TITLE, pageMeta } from "~/lib/web/page-meta";

import type { Route } from "./+types/root";

import "./app.css";
import "./root.css";

export const middleware: Route.MiddlewareFunction[] = [analyticsMiddleware];

// The user is loaded here so that the header shows it on every page while signed in. Its pilot
// features too, so that any component can ask for them with usePilotFeature(). They are the same
// for everyone. The answer to the cookie banner too, which is shown until the person answers, and
// what PostHog needs to start in the browser, or null when it is off. The same for Sentry.
export async function loader({ request }: Route.LoaderArgs) {
  const user = await getSessionUser(request);
  return {
    baseUrl: requireEnv("BASE_URL"),
    user,
    pilotFeatures: enabledPilotFeatures(),
    analyticsConsent: await getConsent(request),
    posthogConfig: getPosthogConfig(),
    sentryConfig: getSentryConfig(),
  };
}

export const meta: Route.MetaFunction = ({ loaderData }) =>
  loaderData ? pageMeta(loaderData.baseUrl) : [];

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: `${BASE_PATH}/favicon.ico`, sizes: "48x48" },
  { rel: "icon", href: `${BASE_PATH}/favicon.svg`, type: "image/svg+xml" },
  { rel: "apple-touch-icon", href: `${BASE_PATH}/apple-touch-icon.png` },
  // Browsers fetch the manifest without credentials unless asked to, so behind basic auth it
  // would get a 401. With "use-credentials" the browser sends the basic-auth login along.
  { rel: "manifest", href: `${BASE_PATH}/site.webmanifest`, crossOrigin: "use-credentials" },
  {
    rel: "preload",
    href: FiraSansRegular,
    as: "font",
    crossOrigin: "anonymous",
  },
  {
    rel: "preload",
    href: FiraSansMedium,
    as: "font",
    crossOrigin: "anonymous",
  },
  {
    rel: "preload",
    href: FiraSansSemiBold,
    as: "font",
    crossOrigin: "anonymous",
  },
];

export function Layout({ children }: Readonly<{ children: ReactNode }>) {
  // The scripts below need the nonce of the CSP (ADR 17).
  const nonce = useNonce();
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const sentryConfig = useRouteLoaderData<typeof loader>("root")?.sentryConfig;
  return (
    <html lang="de">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {/* The page has a light and a dark scheme (app.css). Said here too, the browser paints the
            right background before the styles arrive, without a white flash in dark mode. */}
        <meta name="color-scheme" content="light dark" />
        {/* Text follows the text size set in the operating system, on phones too. KERN sizes text
            in rem, so it scales with it. */}
        <meta name="text-scale" content="scale" />
        {/* Read by entry.client before the page hydrates (ADR 18). */}
        {sentryConfig && <meta name={SENTRY_META_NAME} content={JSON.stringify(sentryConfig)} />}
        <Meta />
        <Links />
        <title>{notFound ? NOT_FOUND_TITLE : PAGE_TITLE}</title>
        {/* Installs Temporal, and an Intl.DateTimeFormat that formats Temporal values, in browsers
            that do not have them yet (Safari); browsers with a native Temporal keep theirs. It
            blocks parsing on purpose: React Router starts the route modules from an async module
            script, which waits for neither deferred scripts nor entry.client, and an import in a
            module would not do either, because the bundler moves a module's own code behind the
            chunks it imports. */}
        <script src={temporalPolyfill} nonce={nonce} />
      </head>
      <body>
        {children}
        <ScrollRestoration nonce={nonce} />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

// A route hides the cookie banner with `export const handle = { hideCookieBanner: true }`.
function hidesCookieBanner(handle: unknown): boolean {
  return Boolean((handle as { hideCookieBanner?: boolean } | undefined)?.hideCookieBanner);
}

export default function App() {
  const { analyticsConsent, posthogConfig } = useLoaderData<typeof loader>();
  // Here and not in Layout, which also renders error pages, where the loader data can be missing.
  usePosthog(posthogConfig, analyticsConsent);
  const hideCookieBanner = useMatches().some(({ handle }) => hidesCookieBanner(handle));
  const showCookieBanner = analyticsConsent === undefined && !hideCookieBanner;
  return (
    <>
      {showCookieBanner && <CookieBanner />}
      <Outlet />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;

  let title = "Oops!";

  let message = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    title = "Error";
    message = error.statusText || message;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    message = error.message;
    stack = error.stack;
  }

  return (
    <AppShell>
      <DefaultPage>
        <KernAlert type="error" title={title} message={message} />
        {stack && (
          <pre className="app-error-stack">
            <code>{stack}</code>
          </pre>
        )}
      </DefaultPage>
    </AppShell>
  );
}
