import { BASE_PATH, expect, test } from "./fixtures.ts";

// .env.e2e switches the kitchen sink on, as staging does. Production answers 404 (unit tests).

test("the kitchen sink lists the states of a page and opens one with its fixture data", async ({
  page,
}) => {
  await page.goto(`${BASE_PATH}/kitchen-sink`);
  await expect(page.getByRole("heading", { level: 1, name: "Kitchen Sink" })).toBeVisible();

  const overview = page.getByRole("region", { name: "Übersicht" });
  await overview.getByRole("link", { name: "Terminumfragen in allen Status", exact: true }).click();

  await expect(page).toHaveURL(`${BASE_PATH}/kitchen-sink/uebersicht/liste`);
  await expect(page.getByRole("cell", { name: /^574 C 2\/99/ })).toBeVisible();
  const table = page.getByRole("region", { name: "Terminumfragen" });
  await expect(table.getByText("Kein Zeitfenster passt")).toBeVisible();
});

test("a state that a form submission leads to renders its action data", async ({ page }) => {
  await page.goto(`${BASE_PATH}/kitchen-sink/startseite/link-gesendet`);
  await expect(page.getByText(/Ihr Anmelde-Link wurde versendet/)).toBeVisible();
});

test("an unknown state answers 404", async ({ page }) => {
  const response = await page.goto(`${BASE_PATH}/kitchen-sink/startseite/gibt-es-nicht`);
  expect(response?.status()).toBe(404);
});
