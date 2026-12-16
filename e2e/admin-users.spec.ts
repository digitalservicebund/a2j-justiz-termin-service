import { execFileSync } from "node:child_process";

import { sql } from "kysely";

import {
  BASE_PATH,
  baseURL,
  expect,
  issueMagicLink,
  signIn,
  startPageURL,
  test,
  pickCourt,
} from "./fixtures.ts";

const ADMIN = `${BASE_PATH}/admin`;
const adminURL = `${baseURL}/admin`;
const nameField = { name: /^Name/ };

test("only an administrator sees the administration in the sidebar", async ({ page, users }) => {
  await signIn(page, await users.create({ roles: ["richter"] }));
  const nav = page.getByRole("navigation", { name: "Bereiche" });
  await expect(nav.getByRole("link", { name: "Einstellungen" })).toBeVisible();
  await expect(nav.getByText("Administration")).toHaveCount(0);

  await page.context().clearCookies();
  await signIn(page, await users.createAdmin());
  await nav.getByRole("link", { name: "Administration" }).click();
  await expect(page).toHaveURL(adminURL);
  await expect(nav.getByRole("link", { name: "Administration" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("heading", { level: 1, name: "Administration" })).toBeAttached();
  await expect(page.getByRole("heading", { level: 2, name: "Personen" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Domains" })).toBeVisible();
});

test("an administrator adds a judge and an administrator and deletes a user through the UI", async ({
  page,
  browser,
  users,
  db,
  extraHTTPHeaders,
}) => {
  const admin = await users.createAdmin();
  await signIn(page, admin);
  await page.goto(ADMIN);
  const people = page.getByRole("region", { name: "Personen" });

  // A judge, with a name and a court.
  await page.getByRole("link", { name: "Richter:in hinzufügen" }).click();
  await expect(page).toHaveURL(`${baseURL}/admin/users/neu/richter`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Geben Sie die Daten der Person an",
  );
  const judgeEmail = users.email();
  await page.getByRole("textbox", nameField).fill("Judge A");
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(judgeEmail);
  await pickCourt(page);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(adminURL);
  await expect(page.getByRole("alert")).toHaveCount(0);
  const judgeRow = people.getByRole("row").filter({ hasText: judgeEmail });
  await expect(judgeRow.getByRole("cell")).toHaveText([
    "Judge A",
    judgeEmail,
    "Gericht",
    "Amtsgericht Biberach an der Riß",
    "",
  ]);
  const judge = await db
    .selectFrom("user")
    .innerJoin("richter", "richter.user_id", "user.id")
    .select(["user.id", "user.name", "user.email", "user.roles", "richter.court_code"])
    .where("user.email", "=", judgeEmail)
    .executeTakeFirstOrThrow();
  expect(judge).toMatchObject({ name: "Judge A", roles: ["richter"], court_code: "B2402" });

  // An administrator, without a name and without a court field: they get Testgericht.
  await page.getByRole("link", { name: "Admin hinzufügen" }).click();
  await expect(page).toHaveURL(`${baseURL}/admin/users/neu/admin`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Geben Sie die Daten der Administrationsperson an",
  );
  await expect(page.getByRole("searchbox", { name: "Gericht" })).toHaveCount(0);
  const adminEmail = users.email();
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(adminEmail);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(adminURL);
  await expect(
    people.getByRole("row").filter({ hasText: adminEmail }).getByRole("cell"),
  ).toHaveText(["–", adminEmail, "Admin", "Testgericht", ""]);
  expect(
    await db
      .selectFrom("user")
      .innerJoin("richter", "richter.user_id", "user.id")
      .select(["user.name", "user.roles", "richter.court_code"])
      .where("user.email", "=", adminEmail)
      .executeTakeFirstOrThrow(),
  ).toEqual({ name: "", roles: ["admin"], court_code: "F-TEST" });

  // The own row has no trash icon.
  await expect(
    people
      .getByRole("row")
      .filter({ hasText: `${admin.email} (Sie)` })
      .getByRole("button"),
  ).toHaveCount(0);

  // Deleting the judge ends their session and invalidates links that were not opened yet.
  const otherContext = await browser.newContext({ extraHTTPHeaders });
  try {
    const otherPage = await otherContext.newPage();
    // A new judge starts with the setup (Einrichtung).
    await signIn(otherPage, judge, { landing: "/einrichtung" });
    const pendingLink = await issueMagicLink(page.request, judgeEmail);

    await judgeRow.getByRole("button", { name: `${judgeEmail} entfernen` }).click();
    await expect(page).toHaveURL(adminURL);
    await expect(judgeRow).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await db.selectFrom("user").select("id").where("id", "=", judge.id).execute()).toEqual(
      [],
    );
    expect(
      await db.selectFrom("session").select("id").where("userId", "=", judge.id).execute(),
    ).toEqual([]);
    expect(
      await db
        .selectFrom("verification")
        .select("id")
        // Only magic links hold JSON; other tests may add other rows meanwhile.
        .where("identifier", "like", "magic-link:%")
        .where(sql<string>`"value"::jsonb ->> 'email'`, "=", judgeEmail)
        .execute(),
    ).toEqual([]);
    await otherPage.reload();
    await expect(otherPage).toHaveURL(startPageURL);

    // Re-adding the address does not reactivate the old link.
    await page.getByRole("link", { name: "Richter:in hinzufügen" }).click();
    await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(judgeEmail);
    await pickCourt(page);
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(people.getByRole("row").filter({ hasText: judgeEmail })).toBeVisible();
    await otherPage.goto(pendingLink);
    await expect(otherPage).toHaveURL(/\/\?error=INVALID_TOKEN/);
    await expect(
      otherPage.getByRole("alert").filter({ hasText: "Ihr Anmelde-Link ist abgelaufen." }),
    ).toBeVisible();
  } finally {
    await otherContext.close();
  }
});

test("the forms check every field and show the errors under it", async ({ page, users, db }) => {
  const existing = await users.create();
  await signIn(page, await users.createAdmin());

  await page.goto(`${ADMIN}/users/neu/richter`);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geben Sie eine E‑Mail-Adresse an", { exact: true })).toBeVisible();
  await expect(page.getByText("Wählen Sie ein Gericht aus", { exact: true })).toBeVisible();

  await page.getByRole("textbox", nameField).fill("Judge B");
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill("not an address");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("Geben Sie eine gültige E‑Mail-Adresse an", { exact: true }),
  ).toBeVisible();
  // What was typed stays.
  await expect(page.getByRole("textbox", nameField)).toHaveValue("Judge B");

  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(existing.email);
  await pickCourt(page);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("Eine Person mit dieser E‑Mail-Adresse existiert bereits", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Person nicht hinzugefügt")).toHaveCount(0);
  expect(
    await db.selectFrom("user").select("id").where("email", "=", existing.email).execute(),
  ).toEqual([{ id: existing.id }]);

  await page.goto(`${ADMIN}/users/neu/admin`);
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(existing.email);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("Eine Person mit dieser E‑Mail-Adresse existiert bereits", { exact: true }),
  ).toBeVisible();
});

test("the people can be sorted and filtered by role, also without JavaScript", async ({
  page,
  users,
}) => {
  const admin = await users.createAdmin();
  const judge = await users.create({ roles: ["richter"] });
  await signIn(page, admin);
  await page.goto(ADMIN);
  const people = page.getByRole("region", { name: "Personen" });
  const emails = async () =>
    (await people.getByRole("row").allTextContents()).filter(
      (text) => text.includes(admin.email) || text.includes(judge.email),
    );
  // Administrators come first by default.
  expect((await emails())[0]).toContain(admin.email);

  // Sorting by court puts the judge at a real court before the administrators at Testgericht.
  await people.getByRole("combobox", { name: "Sortieren" }).selectOption("gericht-a-z");
  await people.getByRole("button", { name: "Anwenden" }).click();
  await expect(page).toHaveURL(/sortierung=gericht-a-z/);
  expect((await emails())[0]).toContain(judge.email);

  // The filters come before the sorting.
  await expect(people.getByRole("combobox")).toHaveText([
    /Alle Rollen/,
    /Alle Gerichte/,
    /Rolle: Admin zuerst/,
  ]);
  await people.getByRole("combobox", { name: "Rolle" }).selectOption("admin");
  await people.getByRole("button", { name: "Anwenden" }).click();
  await expect(page).toHaveURL(/rolle=admin/);
  await expect(people.getByRole("combobox", { name: "Sortieren" })).toHaveValue("gericht-a-z");
  await expect(people.getByRole("row").filter({ hasText: admin.email })).toBeVisible();
  await expect(people.getByRole("row").filter({ hasText: judge.email })).toHaveCount(0);
  for (const row of await people
    .getByRole("row")
    .filter({ has: page.getByRole("cell") })
    .all()) {
    await expect(row.getByRole("cell").nth(2)).toHaveText("Admin");
  }

  // Sorting the domains keeps the choice for the people.
  const domains = page.getByRole("region", { name: "Domains" });
  await domains.getByRole("combobox", { name: "Sortieren" }).selectOption("z-a");
  await domains.getByRole("button", { name: "Anwenden" }).click();
  await expect(page).toHaveURL(/domain-sortierung=z-a/);
  await expect(page).toHaveURL(/rolle=admin/);

  // Only real courts leaves the judge at another court; administrators are at Testgericht.
  await people.getByRole("combobox", { name: "Rolle" }).selectOption("alle");
  await people.getByRole("combobox", { name: "Gericht" }).selectOption("echte");
  await people.getByRole("button", { name: "Anwenden" }).click();
  await expect(page).toHaveURL(/gericht=echte/);
  await expect(people.getByRole("row").filter({ hasText: judge.email })).toBeVisible();
  await expect(people.getByRole("row").filter({ hasText: admin.email })).toHaveCount(0);
  await expect(people.getByRole("combobox", { name: "Gericht" })).toHaveValue("echte");
});

test("the former pages of the administration lead to it", async ({ page, users }) => {
  const user = await users.create();
  await signIn(page, await users.createAdmin());
  for (const path of [
    "/admin/users",
    "/admin/domains",
    "/admin/users/neu",
    `/admin/users/${user.id}`,
    "/admin/domains/example.com",
  ]) {
    await page.goto(`${BASE_PATH}${path}`);
    await expect(page, path).toHaveURL(adminURL);
  }
});

test("deleting rejects the own account, invalid forms and cross-origin requests", async ({
  page,
  users,
  db,
}) => {
  const admin = await users.createAdmin();
  const user = await users.create();
  await signIn(page, admin);

  const invalidForms: Array<[string, Record<string, string>]> = [
    ["/admin", { intent: "delete-user", userId: admin.id }],
    ["/admin", { intent: "delete-user" }],
    ["/admin", { intent: "delete-domain", domain: "person@example.com" }],
    ["/admin", { intent: "unknown" }],
    ["/admin/users/neu/richter", { email: users.email(), courtCode: "Q0000" }],
  ];
  for (const [path, form] of invalidForms) {
    expect((await page.request.post(`${BASE_PATH}${path}`, { form })).status(), path).toBe(400);
  }
  expect((await page.request.get(`${BASE_PATH}/admin/users/neu/klaeger`)).status()).toBe(404);
  const crossOrigin = await page.request.post(`${BASE_PATH}/admin`, {
    form: { intent: "delete-user", userId: user.id },
    headers: { Origin: "https://untrusted.example" },
  });
  expect(crossOrigin.status()).toBe(400);
  expect(
    await db.selectFrom("user").select("id").where("id", "in", [admin.id, user.id]).execute(),
  ).toHaveLength(2);
});

test("the CLI creates an administrator at Testgericht, with or without a name", async ({
  users,
  db,
}) => {
  const email = users.email();
  execFileSync(process.execPath, ["scripts/create-admin.ts", "--email", email]);
  expect(
    await db
      .selectFrom("user")
      .innerJoin("richter", "richter.user_id", "user.id")
      .select(["user.name", "user.roles", "richter.court_code"])
      .where("user.email", "=", email)
      .executeTakeFirstOrThrow(),
  ).toEqual({ name: "", roles: ["admin"], court_code: "F-TEST" });
  expect(() =>
    execFileSync(process.execPath, ["scripts/create-admin.ts", "--email", email], {
      stdio: "pipe",
    }),
  ).toThrow();
});

test("without JavaScript the court is found with a search the server answers", async ({
  page,
  users,
  db,
}) => {
  await signIn(page, await users.createAdmin());
  await page.goto(`${ADMIN}/users/neu/richter`);
  const email = users.email();
  await page.getByRole("textbox", nameField).fill("Judge S");
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(email);
  const query = page.getByRole("searchbox", { name: "Gericht" });

  // An empty search asks for a query; the other fields stay as typed.
  await page.getByRole("button", { name: "Suchen" }).click();
  await expect(
    page.getByText("Geben Sie einen Namen oder Code ein", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveValue(email);

  // Nothing matches.
  await query.fill("Nirgendwo");
  await page.getByRole("button", { name: "Suchen" }).click();
  await expect(page.getByText(/Kein Gericht gefunden/)).toBeVisible();

  // Enter in the search field searches; a long list is cut.
  await query.fill("Amtsgericht");
  await query.press("Enter");
  const results = page.getByRole("group", { name: "Suchergebnisse für „Amtsgericht“" });
  await expect(results.getByRole("radio")).toHaveCount(20);
  await expect(results.getByText(/Die ersten 20 von \d+ Gerichten/)).toBeVisible();

  // Saving without picking one asks for a court.
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Wählen Sie ein Gericht aus", { exact: true })).toBeVisible();

  // A code finds its court, picked as the only match; Enter in another field then saves.
  await query.fill("B2402");
  await page.getByRole("button", { name: "Suchen" }).click();
  await expect(page.getByRole("radio", { name: /Amtsgericht Biberach an der Riß/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Baden-Württemberg/ })).toBeVisible();
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).press("Enter");
  await expect(page).toHaveURL(adminURL);
  const stored = await db
    .selectFrom("user")
    .innerJoin("richter", "richter.user_id", "user.id")
    .select(["name", "court_code"])
    .where("email", "=", email)
    .executeTakeFirstOrThrow();
  expect(stored).toEqual({ name: "Judge S", court_code: "B2402" });
});

test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("the court field becomes a list to search while typing", async ({ page, users, db }) => {
    await signIn(page, await users.createAdmin());
    await page.goto(`${ADMIN}/domains/neu`);
    const domain = `${users.email().split("@")[0]}.example.com`;
    await page.getByRole("textbox", { name: "Domain" }).fill(domain);
    const field = page.getByRole("combobox", { name: "Gericht" });
    await expect(field).toHaveAttribute("aria-autocomplete", "list");
    await expect(page.getByRole("button", { name: "Suchen" })).toHaveCount(0);
    await field.fill("Biberach an der");
    await page.getByRole("option", { name: "Amtsgericht Biberach an der Riß" }).click();
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page).toHaveURL(adminURL);
    const stored = await db
      .selectFrom("allowed_domain")
      .select("court_code")
      .where("domain", "=", domain)
      .executeTakeFirstOrThrow();
    expect(stored.court_code).toBe("B2402");
  });
});
