import { reactRouter } from "@react-router/dev/vite";
import { defineConfig, type Plugin } from "vite";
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

export default defineConfig({
  base: `${BASE_PATH}/`,
  environments: {
    ssr: {
      build: {
        rollupOptions: { input: { index: "./app/app.ts", daily: "./scripts/daily.ts" } },
      },
    },
  },
  plugins: [reactRouter(), devtoolsJson(), dailyJobEntry()],
  resolve: { tsconfigPaths: true },
});
