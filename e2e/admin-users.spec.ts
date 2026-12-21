import { execFileSync } from "node:child_process";

import { sql } from "kysely";

import {
  BASE_PATH,
  baseURL,
  expect,
  issueMagicLink,
  pickCourt,
  signIn,
  startPageURL,
  test,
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

// The court field needs JavaScript, which the administration expects.
test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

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
    await pickCourt(page, "Biberach an der", "Amtsgericht Biberach an der Riß");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page).toHaveURL(adminURL);
    await expect(page.getByRole("alert")).toHaveCount(0);
    const judgeRow = people.getByRole("row").filter({ hasText: judgeEmail });
    await expect(judgeRow.getByRole("cell")).toHaveText([
      "Judge A",
      judgeEmail,
      "Richter:in",
      "Amtsgericht Biberach an der Riß",
      // The edit and trash icons, with the closed dialog.
      /^Person löschen\?/,
    ]);
    const judge = await db
      .selectFrom("user")
      .select(["user.id", "user.name", "user.email", "user.roles", "user.court_code"])
      .where("user.email", "=", judgeEmail)
      .executeTakeFirstOrThrow();
    expect(judge).toMatchObject({ name: "Judge A", roles: ["richter"], court_code: "B2402" });

    // An administrator without a name and without a court, who is no judge.
    const stored = (email: string) =>
      db
        .selectFrom("user")
        .select(["user.name", "user.roles", "user.court_code"])
        .where("user.email", "=", email)
        .executeTakeFirstOrThrow();
    await page.getByRole("link", { name: "Admin hinzufügen" }).click();
    await expect(page).toHaveURL(`${baseURL}/admin/users/neu/admin`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Geben Sie die Daten der Administrationsperson an",
    );
    const adminEmail = users.email();
    await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(adminEmail);
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page).toHaveURL(adminURL);
    await expect(
      people.getByRole("row").filter({ hasText: adminEmail }).getByRole("cell"),
    ).toHaveText(["–", adminEmail, "Admin", "–", /^Person löschen\?/]);
    expect(await stored(adminEmail)).toEqual({ name: "", roles: ["admin"], court_code: null });

    // An administrator with a court, who is a judge too.
    await page.getByRole("link", { name: "Admin hinzufügen" }).click();
    const bothEmail = users.email();
    await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(bothEmail);
    await pickCourt(page, "Testg", "Testgericht", "Gericht - Optional");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page).toHaveURL(adminURL);
    await expect(
      people.getByRole("row").filter({ hasText: bothEmail }).getByRole("cell"),
    ).toHaveText(["–", bothEmail, "Admin, Richter:in", "Testgericht", /^Person löschen\?/]);
    expect(await stored(bothEmail)).toEqual({
      name: "",
      roles: ["admin", "richter"],
      court_code: "F-TEST",
    });

    // The own row says so and has no trash icon.
    await expect(people.getByRole("row").filter({ hasText: admin.email })).toContainText("(Sie)");
    await expect(
      people.getByRole("row").filter({ hasText: admin.email }).getByRole("button"),
    ).toHaveCount(0);

    // Deleting the judge ends their session and invalidates links that were not opened yet.
    const otherContext = await browser.newContext({ extraHTTPHeaders });
    try {
      const otherPage = await otherContext.newPage();
      // A new judge starts with the setup (Einrichtung).
      await signIn(otherPage, judge, { landing: "/einrichtung" });
      const pendingLink = await issueMagicLink(page.request, judgeEmail);

      // The trash icon asks first, with the focus on "Abbrechen", the safe choice; "Abbrechen"
      // keeps the person and gives the focus back. Opened with the keyboard, as only that focuses
      // the button in every browser: Safari does not focus a button on a click.
      const trash = judgeRow.getByRole("button", { name: `${judgeEmail} entfernen` });
      const dialog = page.getByRole("dialog", { name: "Person löschen?" });
      await trash.focus();
      await page.keyboard.press("Enter");
      await expect(dialog).toContainText(`${judgeEmail} verliert den Zugang.`);
      await expect(dialog.getByRole("button", { name: "Abbrechen" })).toBeFocused();
      await dialog.getByRole("button", { name: "Abbrechen" }).click();
      await expect(dialog).toBeHidden();
      await expect(trash).toBeFocused();
      await expect(judgeRow).toHaveCount(1);
      await trash.click();
      await dialog.getByRole("button", { name: "Endgültig löschen" }).click();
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
      await pickCourt(page, "Biberach an der", "Amtsgericht Biberach an der Riß");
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
    await pickCourt(page, "Biberach an der", "Amtsgericht Biberach an der Riß");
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
});

// The selects apply as soon as one changes, which needs JavaScript.
test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("the people can be sorted and filtered by role", async ({ page, users }) => {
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
    await expect(page).toHaveURL(/sortierung=gericht-a-z/);
    expect((await emails())[0]).toContain(judge.email);

    // The filters come before the sorting.
    await expect(people.getByRole("combobox")).toHaveText([
      /Alle Rollen/,
      /Alle Gerichte/,
      /Rolle: Admin zuerst/,
    ]);
    await people.getByRole("combobox", { name: "Rolle" }).selectOption("admin");
    await expect(page).toHaveURL(/rolle=admin/);
    await expect(people.getByRole("combobox", { name: "Sortieren" })).toHaveValue("gericht-a-z");
    await expect(people.getByRole("row").filter({ hasText: admin.email })).toBeVisible();
    await expect(people.getByRole("row").filter({ hasText: judge.email })).toHaveCount(0);
    for (const row of await people
      .getByRole("row")
      .filter({ has: page.getByRole("cell") })
      .all()) {
      // Administrators who are judges too have both roles.
      await expect(row.getByRole("cell").nth(2)).toHaveText(/^Admin(, Richter:in)?$/);
    }

    // Sorting the domains keeps the choice for the people.
    const domains = page.getByRole("region", { name: "Domains" });
    await domains.getByRole("combobox", { name: "Sortieren" }).selectOption("z-a");
    await expect(page).toHaveURL(/domain-sortierung=z-a/);
    await expect(page).toHaveURL(/rolle=admin/);

    // Only real courts leaves the judge at another court; administrators are at Testgericht.
    await people.getByRole("combobox", { name: "Rolle" }).selectOption("alle");
    await people.getByRole("combobox", { name: "Gericht" }).selectOption("echte");
    await expect(page).toHaveURL(/gericht=echte/);
    await expect(people.getByRole("row").filter({ hasText: judge.email })).toBeVisible();
    await expect(people.getByRole("row").filter({ hasText: admin.email })).toHaveCount(0);
    await expect(people.getByRole("combobox", { name: "Gericht" })).toHaveValue("echte");
  });
});

test("the former pages of the administration and unknown people lead to it", async ({
  page,
  users,
}) => {
  await signIn(page, await users.createAdmin());
  for (const path of [
    "/admin/users",
    "/admin/domains",
    "/admin/users/neu",
    "/admin/users/someone-deleted",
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

const createAdmin = (...args: string[]) =>
  execFileSync(process.execPath, ["scripts/create-admin.ts", ...args], { stdio: "pipe" });

test("the CLI creates an administrator, who is a judge too when given a court", async ({
  users,
  db,
}) => {
  const stored = (email: string) =>
    db
      .selectFrom("user")
      .select(["user.name", "user.roles", "user.court_code"])
      .where("user.email", "=", email)
      .executeTakeFirst();

  // Without a court: only an administrator.
  const adminOnly = users.email();
  createAdmin("--email", adminOnly);
  expect(await stored(adminOnly)).toEqual({ name: "", roles: ["admin"], court_code: null });

  // With a court: an administrator and a judge at that court.
  const atTestgericht = users.email();
  createAdmin("--email", atTestgericht, "--name", "Admin B", "--court", "F-TEST");
  expect(await stored(atTestgericht)).toEqual({
    name: "Admin B",
    roles: ["admin", "richter"],
    court_code: "F-TEST",
  });
  const atCourt = users.email();
  createAdmin("--email", atCourt, "--court", "B2402");
  expect(await stored(atCourt)).toMatchObject({ court_code: "B2402" });

  // An unknown court or an address that exists already creates nobody.
  const unknownCourt = users.email();
  expect(() => createAdmin("--email", unknownCourt, "--court", "Q0000")).toThrow();
  expect(await stored(unknownCourt)).toBeUndefined();
  expect(() => createAdmin("--email", adminOnly)).toThrow();
});

// The court field needs JavaScript, which the administration expects.
test.describe("editing with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("an administrator changes a person's roles and court, and asks before taking the judge's away", async ({
    page,
    users,
    db,
  }) => {
    const admin = await users.createAdmin();
    const judge = await users.create({ roles: ["richter"], name: "Judge F" });
    const draft = await db
      .insertInto("appointment")
      .values({
        user_id: judge.id,
        aktenzeichen: "574 C 9/26",
        status: "draft",
        court_code: "B2402",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await signIn(page, admin);
    await page.goto(ADMIN);
    const people = page.getByRole("region", { name: "Personen" });
    const row = people.getByRole("row").filter({ hasText: judge.email });
    const stored = () =>
      db
        .selectFrom("user")
        .leftJoin("richter", "richter.user_id", "user.id")
        .select(["user.name", "user.roles", "user.court_code", "richter.setup_completed_at"])
        .where("user.id", "=", judge.id)
        .executeTakeFirstOrThrow();

    // Make the judge an administrator too, at Testgericht; their draft moves along.
    await row.getByRole("link", { name: `${judge.email} bearbeiten` }).click();
    await expect(page).toHaveURL(`${baseURL}/admin/users/${judge.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Person bearbeiten");
    await expect(page.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveValue(judge.email);
    await expect(page.getByRole("textbox", { name: "E‑Mail-Adresse" })).not.toBeEditable();
    await page.getByRole("textbox", nameField).fill("Judge G");
    await page.getByRole("checkbox", { name: "Admin" }).check();
    await page.getByRole("button", { name: "Eingabe löschen" }).click();
    await pickCourt(page, "Testg", "Testgericht");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page).toHaveURL(adminURL);
    await expect(row.getByRole("cell")).toHaveText([
      "Judge G",
      judge.email,
      "Admin, Richter:in",
      "Testgericht",
      /^Person löschen\?/,
    ]);
    expect(await stored()).toMatchObject({
      name: "Judge G",
      roles: ["admin", "richter"],
      court_code: "F-TEST",
    });
    expect(
      await db
        .selectFrom("appointment")
        .select("court_code")
        .where("id", "=", draft.id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ court_code: "F-TEST" });

    // Without a court and without the role admin, the person would have no role.
    await row.getByRole("link", { name: `${judge.email} bearbeiten` }).click();
    await page.getByRole("checkbox", { name: "Admin" }).uncheck();
    await page.getByRole("button", { name: "Eingabe löschen" }).click();
    // Clearing the field offers Testgericht again; Escape closes the list.
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(
      page.getByText("Wählen Sie ein Gericht aus oder machen Sie die Person zum Admin", {
        exact: true,
      }),
    ).toBeVisible();

    // Taking the court away asks first; "Abbrechen" changes nothing.
    await page.getByRole("checkbox", { name: "Admin" }).check();
    await page.getByRole("button", { name: "Speichern" }).click();
    const dialog = page.getByRole("dialog", { name: "Rolle Richter:in entfernen?" });
    await expect(dialog).toContainText(
      `${judge.email} ist dann keine Richterin oder kein Richter mehr.`,
    );
    await dialog.getByRole("button", { name: "Abbrechen" }).click();
    await expect(dialog).toBeHidden();
    expect(await stored()).toMatchObject({ roles: ["admin", "richter"], court_code: "F-TEST" });

    await page.getByRole("button", { name: "Speichern" }).click();
    await dialog.getByRole("button", { name: "Rolle entfernen" }).click();
    await expect(page).toHaveURL(adminURL);
    await expect(row.getByRole("cell")).toHaveText([
      "Judge G",
      judge.email,
      "Admin",
      "–",
      /^Person löschen\?/,
    ]);
    // The settings stay for when they are a judge again, and so does the draft.
    expect(await stored()).toMatchObject({ roles: ["admin"], court_code: null });
    expect((await stored()).setup_completed_at).not.toBeNull();
    expect(
      await db.selectFrom("appointment").select("id").where("id", "=", draft.id).execute(),
    ).toHaveLength(1);
  });

  test("administrators cannot take the role admin from themselves", async ({ page, users, db }) => {
    const admin = await users.createAdmin();
    await signIn(page, admin);
    await page.goto(`${ADMIN}/users/${admin.id}`);
    const checkbox = page.getByRole("checkbox", { name: "Admin" });
    await expect(checkbox).toBeChecked();
    await expect(checkbox).toBeDisabled();
    await expect(
      page.getByText("Sie können sich die Rolle Admin nicht selbst entziehen."),
    ).toBeVisible();

    // A request that bypasses the form keeps the role too.
    const response = await page.request.post(`${ADMIN}/users/${admin.id}`, {
      form: { name: "Admin Z", courtCode: "F-TEST" },
    });
    expect(response.ok()).toBe(true);
    expect(
      await db
        .selectFrom("user")
        .select(["name", "roles"])
        .where("id", "=", admin.id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ name: "Admin Z", roles: ["admin", "richter"] });
  });
});
