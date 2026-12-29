import { createTerminus } from "@godaddy/terminus";
import compression from "compression";
import express from "express";

import { getPosthogConfig } from "./app/lib/analytics/config.ts";
import { accessLog } from "./app/lib/infra/access-log.ts";
import { limitRequestBody } from "./app/lib/infra/body-limit.ts";
import { cspReportHandler } from "./app/lib/infra/csp-report.ts";
import { log } from "./app/lib/infra/logging.ts";
import { requestContext } from "./app/lib/infra/request-context.ts";
import { securityHeaders } from "./app/lib/infra/security-headers.ts";
import { flushSentry, getSentryConfig, startSentry } from "./app/lib/infra/sentry.ts";
import { SHUTDOWN_DELAY_MS, shutdownOptions } from "./app/lib/infra/shutdown.ts";
import { BASE_PATH } from "./app/lib/web/base-path.ts";

// Short-circuit the type-checking of the built output.
const BUILD_PATH = "./build/server/index.js";
const DEVELOPMENT = process.env.NODE_ENV === "development";
const PORT = Number.parseInt(process.env.PORT || "3000");

// Errors go to Sentry from here on, if it is configured: every line logged as an error (ADR 18).
startSentry();

// Log what nothing else caught, then exit: Kubernetes restarts the pod in a known state. The log
// line goes to Sentry, which needs a moment to send it.
process.on("uncaughtException", async (error) => {
  log.fatal({ err: error }, "uncaught exception");
  await flushSentry();
  process.exit(1);
});
process.on("unhandledRejection", async (reason) => {
  log.fatal({ err: reason }, "unhandled promise rejection");
  await flushSentry();
  process.exit(1);
});

// The server does not migrate: it connects as jts_app, which may not change the schema. Deployed,
// a job migrates before the rollout; locally `pnpm dev` and the E2E run migrate first.

const app = express();
// Trust one hop (the Traefik ingress), which terminates TLS and forwards
// plain HTTP internally. Without this, req.protocol reports "http" while
// the browser's Origin header is "https", which fails React Router's
// single-fetch CSRF origin check and returns 400 on every action request.
app.set("trust proxy", 1);
app.use(requestContext);
app.use(compression());
app.disable("x-powered-by");
// Security headers and the CSP on every response (ADR 17). Not the CSP in development: Vite's
// development server injects scripts without a nonce.
app.use(
  securityHeaders({
    posthogHost: getPosthogConfig()?.apiHost,
    sentryDsn: getSentryConfig()?.dsn,
    contentSecurityPolicy: !DEVELOPMENT,
  }),
);

// We cannot serve a robots.txt at the host root, so keep search engines from indexing any response
// (pages, assets, feeds) with a header instead. Crawlers can only honour it while they may fetch the page.
app.use((_req, res, next) => {
  // Keep in line with the robots meta tag in app/lib/page-meta.ts.
  res.set("X-Robots-Tag", "noindex, nofollow");
  next();
});

// Convenience for visitors of the bare host. Everything else outside BASE_PATH is a 404.
app.get("/", (_req, res) => res.redirect(302, `${BASE_PATH}/`));
// The router's basename ends in a slash (see react-router.config.ts), so the front page only exists
// at BASE_PATH/. Express treats both spellings alike, so compare the path itself.
app.use((req, res, next) => {
  if (req.path !== BASE_PATH) return next();
  const query = req.originalUrl.slice(req.originalUrl.indexOf("?") + 1);
  const hasQuery = req.originalUrl.includes("?");
  return res.redirect(302, `${BASE_PATH}/${hasQuery ? `?${query}` : ""}`);
});
app.use(limitRequestBody);

// Closes what the app holds when the server shuts down; set below for development and production.
let closeConnections = async () => {};

if (DEVELOPMENT) {
  log.info("starting development server");
  const viteDevServer = await import("vite").then((vite) =>
    vite.createServer({
      server: { middlewareMode: true },
    }),
  );
  app.use(cspReportHandler());
  app.use(viteDevServer.middlewares);
  // Vite reloads the app module when it changes; the background work keeps a single connection.
  (await viteDevServer.ssrLoadModule("./app/app.ts")).startBackgroundWork();
  closeConnections = async () => {
    await (await viteDevServer.ssrLoadModule("./app/app.ts")).closeConnections();
    await viteDevServer.close();
  };
  app.use(async (req, res, next) => {
    try {
      const source = await viteDevServer.ssrLoadModule("./app/app.ts");
      return await source.app(req, res, next);
    } catch (error) {
      if (typeof error === "object" && error instanceof Error) {
        viteDevServer.ssrFixStacktrace(error);
      }
      next(error);
    }
  });
} else {
  log.info("starting production server");
  app.use(
    `${BASE_PATH}/assets`,
    express.static("build/client/assets", { immutable: true, maxAge: "1y" }),
  );
  const build = await import(BUILD_PATH);
  app.use(accessLog(await build.routeManifest()));
  app.use(cspReportHandler());
  app.use(BASE_PATH, express.static("build/client", { maxAge: "1h" }));
  build.startBackgroundWork();
  closeConnections = () => build.closeConnections();
  app.use(build.app);
}

const server = app.listen(PORT, () => {
  log.info({ port: PORT }, "server is listening");
});

// Readiness, delay and drain on SIGTERM or Ctrl-C: see shutdown.ts.
createTerminus(
  server,
  shutdownOptions({
    closeConnections: async () => {
      await closeConnections();
      await flushSentry();
    },
    delayMs: DEVELOPMENT ? 0 : SHUTDOWN_DELAY_MS,
  }),
);
