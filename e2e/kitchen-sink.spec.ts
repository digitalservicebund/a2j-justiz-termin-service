import { BASE_PATH, expect, test } from "./fixtures.ts";

test("the kitchen sink lists the states of a page and opens one with its fixture data", async ({
  page,
}) => {
  await page.goto(`${BASE_PATH}/kitchen-sink`);
  await expect(page.getByRole("heading", { level: 1, name: "Kitchen Sink" })).toBeVisible();

  const overview = page.getByRole("region", { name: "Übersicht" });
  await overview.getByRole("link", { name: "Terminanfragen in allen Status", exact: true }).click();

  await expect(page).toHaveURL(`${BASE_PATH}/kitchen-sink/uebersicht/liste`);
  await expect(page.getByRole("cell", { name: /^574 C 2\/99/ })).toBeVisible();
  const table = page.getByRole("region", { name: "Terminanfragen" });
  await expect(table.getByText("Alle haben ihre Verfügbarkeiten angegeben")).toBeVisible();
});

test("a state that a form submission leads to renders its action data", async ({ page }) => {
  await page.goto(`${BASE_PATH}/kitchen-sink/startseite/link-gesendet`);
  await expect(page.getByText(/Ihr Anmelde-Link wurde versendet/)).toBeVisible();
});

test("the kitchen sink lists the e-mails and previews each variant", async ({ page }) => {
  await page.goto(`${BASE_PATH}/kitchen-sink`);
  const section = page.getByRole("region", { name: "E-Mail: Terminanfrage abgeschlossen" });
  await expect(
    section.getByText(
      "Betreff: Alle Verfahrensbeteiligten haben ihre Verfügbarkeiten angegeben. 574 C 65412/26.",
    ),
  ).toBeVisible();
  await section.getByRole("link", { name: "Alle haben geantwortet", exact: true }).click();

  await expect(page).toHaveURL(
    `${BASE_PATH}/kitchen-sink/e-mail/terminanfrage-abgeschlossen/alle-geantwortet`,
  );
  await expect(page.getByText("Alle haben ihre Verfügbarkeiten angegeben.")).toBeVisible();
  await expect(page.getByRole("img", { name: /Bundesministerium der Justiz/ })).toBeVisible();

  const response = await page.goto(`${BASE_PATH}/kitchen-sink/e-mail/neue-antwort/gibt-es-nicht`);
  expect(response?.status()).toBe(404);
});

test("an unknown state answers 404", async ({ page }) => {
  const response = await page.goto(`${BASE_PATH}/kitchen-sink/startseite/gibt-es-nicht`);
  expect(response?.status()).toBe(404);
});

// The kitchen sink holds every page in each of its states, so it can check them all. E-mails and
// PDFs are no pages of the app.
test("every page has exactly one level-1 heading", async ({ page }) => {
  test.slow();
  await page.goto(`${BASE_PATH}/kitchen-sink`);
  const states = await page
    .getByRole("main")
    .getByRole("link")
    .evaluateAll((links) =>
      links
        .map((link) => link.getAttribute("href") ?? "")
        .filter(
          (href) => /\/kitchen-sink\/[^/]+\/[^/]+$/.test(href) && !/\/(e-mail|pdf)\//.test(href),
        ),
    );
  expect(states.length).toBeGreaterThan(100);

  for (const href of new Set(states)) {
    await page.goto(href);
    await expect(page.getByRole("heading", { level: 1 }), href).toHaveCount(1);
  }
});
