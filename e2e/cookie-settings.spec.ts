import type { Page } from "@playwright/test";

import { BASE_PATH, baseURL, expect, signIn, startPageURL, test } from "./fixtures.ts";

// Every visitor is asked for consent, so the cookie settings page is open to everyone: guests,
// participants with a survey link and signed-in judges.
const COOKIE_SETTINGS = `${BASE_PATH}/cookie-einstellungen`;

test("a visitor who is not signed in agrees, and then withdraws the consent", async ({ page }) => {
  const response = await page.goto(COOKIE_SETTINGS);
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(`${baseURL}/cookie-einstellungen`);
  await expect(page.getByRole("radio", { name: "Ja" })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "Nein" })).not.toBeChecked();
  expect(await consentCookie(page)).toBeUndefined();

  await answer(page, "Ja");
  expect(await consentCookie(page)).toMatchObject({
    path: BASE_PATH,
    httpOnly: true,
    sameSite: "Lax",
  });
  expect(await storedConsent(page)).toBe(true);

  await answer(page, "Nein");
  expect(await storedConsent(page)).toBe(false);
});

test("a visitor who saves without an answer is asked for one and nothing is stored", async ({
  page,
}) => {
  await page.goto(COOKIE_SETTINGS);
  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(page).toHaveURL(`${baseURL}/cookie-einstellungen`);
  await expect(page.locator(".kern-fieldset--error")).toBeVisible();
  expect(await consentCookie(page)).toBeUndefined();
});

test("a signed-in judge changes the consent", async ({ page, users }) => {
  const judge = await users.create({ roles: ["richter"] });
  await signIn(page, judge);

  await page.goto(COOKIE_SETTINGS);
  await answer(page, "Nein");
  expect(await storedConsent(page)).toBe(false);
  await expect(page.getByRole("banner").getByText(judge.email)).toBeVisible();
  expect(await storedConsent(page)).toBe(false);
});

test("a visitor without JavaScript declines in the banner and stays on the page", async ({
  page,
}) => {
  await page.goto(`${BASE_PATH}/?error=INVALID_TOKEN`);
  const banner = page.getByRole("region", { name: /Nutzung analysieren/ });
  await expect(banner).toBeVisible();

  await banner.getByRole("button", { name: "Ablehnen" }).click();

  await expect(page).toHaveURL(`${baseURL}/?error=INVALID_TOKEN`);
  await expect(banner).toHaveCount(0);
  expect(await storedConsent(page)).toBe(false);
});

test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("a visitor agrees in the banner, which disappears without leaving the page", async ({
    page,
  }) => {
    await page.goto(`${BASE_PATH}/`);
    const banner = page.getByRole("region", { name: /Nutzung analysieren/ });

    await banner.getByRole("button", { name: "Zustimmen" }).click();

    await expect(banner).toHaveCount(0);
    await expect(page).toHaveURL(startPageURL);
    // The pressed button is gone with the banner. Keyboard users continue at the page's content.
    await expect(page.getByRole("main")).toBeFocused();
    expect(await storedConsent(page)).toBe(true);
  });

  test("without a PostHog configuration, agreeing loads and stores nothing of PostHog", async ({
    page,
  }) => {
    const elsewhere: string[] = [];
    page.on("request", (request) => {
      if (!request.url().startsWith(baseURL)) elsewhere.push(request.url());
    });
    await page.goto(`${BASE_PATH}/`);
    const banner = page.getByRole("region", { name: /Nutzung analysieren/ });
    await banner.getByRole("button", { name: "Zustimmen" }).click();
    await expect(banner).toHaveCount(0);
    await page.reload({ waitUntil: "networkidle" });

    expect(elsewhere).toEqual([]);
    const cookies = (await page.context().cookies()).map(({ name }) => name);
    expect(cookies).not.toContain("ph_jts");
    expect(cookies).toEqual(["jts.analytics-consent"]);
  });

  test("a failed answer keeps the page and what was typed into it", async ({ page, context }) => {
    await page.goto(`${BASE_PATH}/`, { waitUntil: "networkidle" });
    const banner = page.getByRole("region", { name: /Nutzung analysieren/ });
    const email = page.getByRole("textbox", { name: "E‑Mail-Adresse" });
    await email.fill("person.a@example.com");

    await context.setOffline(true);
    await banner.getByRole("button", { name: "Ablehnen" }).click();

    await expect(banner.getByRole("alert")).toBeVisible();
    await expect(email).toHaveValue("person.a@example.com");
    expect(await consentCookie(page)).toBeUndefined();

    await context.setOffline(false);
    await banner.getByRole("button", { name: "Ablehnen" }).click();

    await expect(banner).toHaveCount(0);
    await expect(email).toHaveValue("person.a@example.com");
    expect(await storedConsent(page)).toBe(false);
  });
});

test("the cookie settings and the kitchen sink do not show the banner", async ({ page }) => {
  const banner = page.getByRole("region", { name: /Nutzung analysieren/ });

  for (const path of ["cookie-einstellungen", "kitchen-sink", "kitchen-sink/uebersicht/leer"]) {
    await page.goto(`${BASE_PATH}/${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(banner).toHaveCount(0);
  }

  // Its own entry shows it once.
  await page.goto(`${BASE_PATH}/kitchen-sink/cookie-banner/ohne-antwort`);
  await expect(banner).toHaveCount(1);
});

test("the footer leads to the cookie settings, where the answer can be changed", async ({
  page,
}) => {
  await page.goto(`${BASE_PATH}/`);
  await page
    .getByRole("region", { name: /Nutzung analysieren/ })
    .getByRole("button", {
      name: "Zustimmen",
    })
    .click();

  await page.getByRole("contentinfo").getByRole("link", { name: "Cookie-Einstellungen" }).click();

  await expect(page).toHaveURL(`${baseURL}/cookie-einstellungen`);
  await expect(page.getByRole("radio", { name: "Ja" })).toBeChecked();
  await answer(page, "Nein");
  expect(await storedConsent(page)).toBe(false);
});

test("an answer from the banner never leads to another site", async ({ request }) => {
  const response = await request.post(COOKIE_SETTINGS, {
    form: { consent: "false", returnTo: "//example.com" },
    maxRedirects: 0,
  });

  expect(response.headers().location).toBe(`${BASE_PATH}/cookie-einstellungen?gespeichert`);
});

async function answer(page: Page, choice: "Ja" | "Nein") {
  await page.getByRole("radio", { name: choice }).check();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(`${baseURL}/cookie-einstellungen?gespeichert`);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("radio", { name: choice })).toBeChecked();
}

async function consentCookie(page: Page) {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === "jts.analytics-consent");
}

// The answer in the cookie. React Router's createCookie stores the value as URL-encoded base64
// of its JSON, so `true` arrives as "dHJ1ZQ%3D%3D".
async function storedConsent(page: Page): Promise<true | false | undefined> {
  const cookie = await consentCookie(page);
  if (!cookie) {
    return undefined;
  }
  return JSON.parse(atob(decodeURIComponent(cookie.value)));
}
