import type { Page } from "@playwright/test";

import { BASE_PATH, baseURL, expect, signIn, test } from "./fixtures.ts";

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
