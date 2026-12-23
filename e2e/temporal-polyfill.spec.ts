import { BASE_PATH, expect, test } from "./fixtures.ts";

// The polyfill matters only once the page's JavaScript runs.
test.use({ javaScriptEnabled: true });

// Safari has no Temporal yet. root.tsx loads temporal-polyfill with a blocking script, so it is in
// place before React Router starts the route modules. This page starts without Temporal, like
// Safari, and has to hydrate and format a date in the browser all the same. The text is in the
// server's HTML too; a different text in the browser would fail hydration with a console error.
test("a page hydrates and formats dates in a browser without Temporal", async ({ page }) => {
  await page.route("**/*", async (route) => {
    // A slow polyfill: the route modules would win the race if they did not have to wait for it.
    if (route.request().url().includes("/assets/global-")) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      return route.continue();
    }
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    // With the page's nonce, or its Content Security Policy blocks the script.
    const nonce = /'nonce-([^']+)'/.exec(response.headers()["content-security-policy"] ?? "")?.[1];
    const body = (await response.text()).replace(
      "<head>",
      `<head><script nonce="${nonce}">delete globalThis.Temporal;</script>`,
    );
    return route.fulfill({ response, body });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  // The page turns the Rückmeldedatum into text in the component, so in the browser as well.
  await page.goto(`${BASE_PATH}/kitchen-sink/terminanfrage-erstellt/mit-beteiligten`);
  // hydrateRoot(document) marks the document as React's container.
  await page.waitForFunction(
    () => Object.keys(document).some((key) => key.startsWith("__reactContainer")),
    undefined,
    { timeout: 5_000 },
  );

  await expect(page.getByText("Montag, 12. Januar 2099, 23:59 Uhr")).toBeVisible();
  expect(
    await page.evaluate(() => ({
      polyfilled: !String(Intl.DateTimeFormat).includes("[native code]"),
      formats: new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin" }).format(
        Temporal.PlainDate.from("2099-01-12"),
      ),
    })),
  ).toEqual({ polyfilled: true, formats: "12.1.2099" });
  expect(errors).toEqual([]);
});
