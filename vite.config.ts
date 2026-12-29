import { fileURLToPath } from "node:url";

import { reactRouter } from "@react-router/dev/vite";
import { sentryReactRouter, type SentryReactRouterBuildOptions } from "@sentry/react-router/vite";
import { defineConfig, type ConfigEnv, type Plugin } from "vite";
import devtoolsJson from "vite-plugin-devtools-json";

import { BASE_PATH } from "./app/lib/web/base-path.ts";

// The daily job (scripts/daily.ts, run by the jts-daily CronJob) is built with the server, so it
// can use the same e-mail templates and PDFs, whose logo and fonts only Vite can import. React
// Router names every server entry after its serverBuildFile, index.js, so the job's entry would
// come out as index2.js. This names it build/server/daily.js and leaves index.js as it is.
function dailyJobEntry(): Plugin {
  return {
    name: "jts:daily-job-entry",
    applyToEnvironment: (environment) => environment.name === "ssr",
    outputOptions(options) {
      const { entryFileNames } = options;
      return {
        ...options,
        entryFileNames: (chunk) => {
          if (chunk.name === "daily") return "daily.js";
          if (typeof entryFileNames === "function") return entryFileNames(chunk);
          return entryFileNames ?? "[name].js";
        },
      };
    },
  };
}

// The self-contained build of temporal-polyfill, which root.tsx loads with a blocking script. The
// package does not export it by name. A regular expression, so that it matches with "?url".
// vitest.config.ts uses it as well.
export const temporalPolyfillScript = {
  find: /^temporal-polyfill-script(?=\?|$)/,
  replacement: fileURLToPath(new URL("node_modules/temporal-polyfill/global.js", import.meta.url)),
};

// Uploads the source maps of the client and the server to Sentry, then deletes them from the build
// (ADR 18). Only in CI, where SENTRY_AUTH_TOKEN is set as a build secret; every other build skips it.
const sentryBuildOptions: SentryReactRouterBuildOptions | undefined = process.env.SENTRY_AUTH_TOKEN
  ? {
      org: "digitalservice",
      project: "a2j-jts",
      authToken: process.env.SENTRY_AUTH_TOKEN,
      release: { name: process.env.COMMIT_SHA },
      telemetry: false,
      // Instruments server dependencies for tracing, which we don't use.
      buildTimeInstrumentation: false,
    }
  : undefined;

async function sentryPlugins(env: ConfigEnv): Promise<Plugin[]> {
  return sentryBuildOptions ? sentryReactRouter(sentryBuildOptions, env) : [];
}

export default defineConfig(async (env) => ({
  base: `${BASE_PATH}/`,
  environments: {
    ssr: {
      build: {
        rollupOptions: { input: { index: "./app/app.ts", daily: "./scripts/daily.ts" } },
      },
    },
  },
  plugins: [reactRouter(), devtoolsJson(), dailyJobEntry(), ...(await sentryPlugins(env))],
  resolve: {
    tsconfigPaths: true,
    alias: [temporalPolyfillScript],
  },
  // Otherwise the dev server bundles the polyfill's "?url" import as a module without a default
  // export, the page fails to hydrate and stays without JavaScript.
  optimizeDeps: { exclude: ["temporal-polyfill-script?url"] },
}));
