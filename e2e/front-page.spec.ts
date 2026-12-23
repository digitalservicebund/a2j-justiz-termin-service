import { BASE_PATH, baseURL, expect, signIn, startPageURL, test } from "./fixtures.ts";

test("front page shows the login, the language links and the process steps", async ({ page }) => {
  await page.goto("/");

  // The content is German, so screen readers and the browser's hyphenation must read it as German.
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(
    page.getByRole("heading", { level: 1, name: "Verhandlungstermin-Finder" }),
  ).toBeVisible();
  await expect(page.getByLabel("E‑Mail-Adresse")).toBeVisible();
  // The named form groups the field and the button for screen readers.
  const login = page.getByRole("form", { name: "Beim Verhandlungstermin-Finder anmelden" });
  await expect(login.getByRole("textbox", { name: "E‑Mail-Adresse" })).toBeVisible();
  await expect(login.getByRole("button", { name: "Anmelden", exact: true })).toBeVisible();

  const languages = page.getByRole("navigation", { name: "Sprachangebote" });
  await expect(languages.getByRole("link", { name: "Leichte Sprache" })).toHaveAttribute(
    "href",
    "https://service.justiz.de/leichtesprache",
  );
  await expect(languages.getByRole("link", { name: "Gebärdensprache" })).toHaveAttribute(
    "href",
    "https://service.justiz.de/gebaerdensprache",
  );

  const breadcrumb = page.getByRole("navigation", { name: "Brotkrumen" });
  await expect(breadcrumb.getByText("Verhandlungstermin-Finder")).toBeVisible();
  await expect(breadcrumb.getByText("Übersicht")).toHaveCount(0);

  const steps = page.getByRole("heading", { name: "Der Ablauf" }).locator("xpath=..");
  await expect(steps.getByRole("listitem")).toHaveText([
    "Das Gericht erstellt die Terminanfrage",
    "Verfahrensbeteiligte teilen ihre Verfügbarkeiten",
    "Das Gericht wählt einen passenden Termin aus",
    "Die Servicestelle verschickt die Ladung",
  ]);

  await expect(page.getByText("Hat Ihnen diese Seite geholfen?")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Problem mit dieser Seite melden" })).toHaveCount(
    0,
  );
});

test("the pilot notice is collapsed until opened", async ({ page }) => {
  await page.goto("/");

  const notice = page.getByText("Verfahrensbeteiligte können den Onlinedienst aktuell nur");
  await expect(notice).toBeHidden();
  await page.getByText("Der Onlinedienst befindet sich in der Erprobung (Pilotprojekt)").click();
  await expect(notice).toBeVisible();
});

test("an unknown address gets the same answer as any other, with the note about the pilot", async ({
  page,
}) => {
  await page.goto("/");

  await page.getByLabel("E‑Mail-Adresse").fill("person.z@example.com");
  await page.getByRole("button", { name: "Anmelden" }).click();

  await expect(
    page.getByText("Während der Pilotierung können nur ausgewählte Gerichte"),
  ).toBeVisible();
});

test("front page has the meta tags for search engines and link previews", async ({
  page,
  request,
}) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Verhandlungstermin-Finder | Justiz-Services");
  const description = page.locator('meta[name="description"]');
  await expect(description).toHaveAttribute("content", /^Der Verhandlungstermin-Finder/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    "content",
    "Verhandlungstermin-Finder | Justiz-Services",
  );
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    "content",
    (await description.getAttribute("content")) ?? "",
  );
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");

  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(image).toBe(`${baseURL}/og-image.png`);
  const response = await request.get(image ?? "");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
});

test("a signed-in user sees a button to the overview instead of the login", async ({
  page,
  users,
}) => {
  const user = await users.create();
  await signIn(page, user);

  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "Verhandlungstermin-Finder" }),
  ).toBeVisible();
  await expect(page.getByText(user.email)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Sprachangebote" })).toBeVisible();
  await expect(page.getByLabel("E‑Mail-Adresse")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Anmelden" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Der Ablauf" })).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "Zum Verhandlungstermin-Finder" }).click();
  await expect(page).toHaveURL(`${baseURL}/overview`);
});

test("the language links are not shown on other pages", async ({ page, users }) => {
  const user = await users.create();
  await signIn(page, user);

  await page.goto(`${BASE_PATH}/overview`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await expect(page.getByRole("navigation", { name: "Sprachangebote" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Leichte Sprache" })).toHaveCount(0);
});

test("the service name in the header links back to the front page", async ({ page, users }) => {
  const user = await users.create();
  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview`);

  await page.getByRole("banner").getByRole("link", { name: "Justiz-Services" }).click();

  await expect(page).toHaveURL(startPageURL);
});

test("a signed-in user stays signed in when following the breadcrumb to the front page", async ({
  page,
  users,
}) => {
  const user = await users.create();
  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview`);

  await page
    .getByRole("navigation", { name: "Brotkrumen" })
    .getByRole("link", { name: "Verhandlungstermin-Finder" })
    .click();

  await expect(page).toHaveURL(startPageURL);
  await expect(page.getByText(user.email)).toBeVisible();
  await expect(page.getByLabel("E‑Mail-Adresse")).toHaveCount(0);
});
