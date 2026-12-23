import type { Page } from "@playwright/test";

import { BASE_PATH, baseURL, expect, pickCourt, signIn, startPageURL, test } from "./fixtures.ts";

// What every response carries (ADR 17); the unit tests in security-headers.test.ts check each value.
const EVERYWHERE = [
  "strict-transport-security",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
  "cross-origin-opener-policy",
  "cross-origin-resource-policy",
  "permissions-policy",
  "content-security-policy",
];

test("pages, assets and health checks carry the security headers", async ({ request }) => {
  const page = await request.get(`${BASE_PATH}/`);
  const html = await page.text();
  const stylesheet = /href="([^"]+\.css)"/.exec(html)?.[1];
  expect(stylesheet).toBeTruthy();

  for (const path of [`${BASE_PATH}/`, stylesheet!, `${BASE_PATH}/health`]) {
    const response = await request.get(path);
    expect(response.ok(), path).toBe(true);
    for (const header of EVERYWHERE)
      expect(response.headers()[header], `${header} on ${path}`).toBeTruthy();
  }
});

test("every script of a page has the nonce of its CSP, and no other script runs", async ({
  request,
}) => {
  const response = await request.get(`${BASE_PATH}/`);
  const nonce = /'nonce-([^']+)'/.exec(response.headers()["content-security-policy"]!)?.[1];
  expect(nonce).toBeTruthy();
  const scripts = (await response.text()).match(/<script\b[^>]*>/gi) ?? [];
  expect(scripts.length).toBeGreaterThan(0);
  for (const script of scripts) expect(script).toContain(`nonce="${nonce}"`);
  // A new nonce for the next response.
  const next = await request.get(`${BASE_PATH}/`);
  expect(next.headers()["content-security-policy"]).not.toContain(nonce);
});

test("the CSP report endpoint takes both report formats and answers 204", async ({ request }) => {
  const legacy = await request.post(`${BASE_PATH}/csp-report`, {
    headers: { "Content-Type": "application/csp-report" },
    data: JSON.stringify({
      "csp-report": {
        "document-uri": `${baseURL}/`,
        "blocked-uri": "inline",
        "effective-directive": "script-src-elem",
      },
    }),
  });
  expect(legacy.status()).toBe(204);
  const reporting = await request.post(`${BASE_PATH}/csp-report`, {
    headers: { "Content-Type": "application/reports+json" },
    data: JSON.stringify([
      {
        type: "csp-violation",
        body: {
          documentURL: `${baseURL}/`,
          blockedURL: "inline",
          effectiveDirective: "script-src",
        },
      },
    ]),
  });
  expect(reporting.status()).toBe(204);
});

// Collects what the CSP blocks on a page, from the page's own securitypolicyviolation events.
async function watchViolations(page: Page) {
  await page.addInitScript(() => {
    const found: string[] = [];
    (globalThis as unknown as { cspViolations: string[] }).cspViolations = found;
    document.addEventListener("securitypolicyviolation", (event) => {
      found.push(
        `${event.effectiveDirective} ${event.blockedURI} in ${event.sourceFile}:${event.lineNumber}`,
      );
    });
  });
  return () =>
    page.evaluate(() => (globalThis as unknown as { cspViolations: string[] }).cspViolations);
}

// React Router has loaded the route modules and taken over the page.
async function expectHydrated(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          Object.keys(
            (globalThis as unknown as { __reactRouterRouteModules?: object })
              .__reactRouterRouteModules ?? {},
          ).length,
      ),
    )
    .toBeGreaterThan(0);
}

test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("the CSP blocks nothing the app needs, on signed-out and signed-in pages", async ({
    page,
    users,
  }) => {
    const violations = await watchViolations(page);

    await page.goto(`${BASE_PATH}/`);
    await expectHydrated(page);
    await page.goto(`${BASE_PATH}/cookie-einstellungen`);
    await expectHydrated(page);

    await signIn(page, await users.create());
    for (const path of ["/overview", "/overview/new", "/einstellungen", "/kalender"]) {
      await page.goto(`${BASE_PATH}${path}`);
      await expectHydrated(page);
    }
    // A navigation in the browser loads the next route's modules through the router.
    await page.getByRole("banner").getByRole("link", { name: "Justiz-Services" }).click();
    await expect(page).toHaveURL(startPageURL);
    await expectHydrated(page);

    expect(await violations()).toEqual([]);
  });

  test("the court field gets its styles with the nonce", async ({ page, users }) => {
    const violations = await watchViolations(page);
    await signIn(page, await users.createAdmin());
    await page.goto(`${BASE_PATH}/admin/users/neu/richter`);
    await expectHydrated(page);
    // react-select writes <style> elements as the field renders and when its list opens.
    await pickCourt(page, "Testg", "Testgericht");
    await expect(page.getByRole("combobox", { name: "Gericht", exact: true })).toBeVisible();
    expect(await page.locator("style[data-emotion]").count()).toBeGreaterThan(0);

    expect(await violations()).toEqual([]);
  });

  test("a form still works with the Origin the browser sends", async ({ page, users }) => {
    const violations = await watchViolations(page);
    // The sign-in posts a form; React Router rejects a post whose Origin is not the app's.
    await signIn(page, await users.create());
    await expect(page).toHaveURL(`${baseURL}/overview`);
    expect(await violations()).toEqual([]);
  });
});
