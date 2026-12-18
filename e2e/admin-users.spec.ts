import { sql } from "kysely";

import {
  BASE_PATH,
  expect,
  issueMagicLink,
  pickCourt,
  signIn,
  startPageURL,
  test,
} from "./fixtures.ts";

const editLink = (email: string) => ({ name: `${email} bearbeiten`, exact: true });

test("an administrator can downgrade another CLI-provisioned administrator through the UI", async ({
  page,
  users,
  db,
}) => {
  const actor = await users.createAdmin();
  const target = await users.createAdmin();
  await signIn(page, actor);
  await page.goto(`${BASE_PATH}/admin/users`);
  await page.getByRole("link", editLink(target.email)).click();
  await page.getByRole("checkbox", { name: "Administratorrechte" }).uncheck();
  await page.getByRole("checkbox", { name: "Kläger", exact: true }).check();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("alert")).toContainText("Gespeichert");
  expect(
    await db.selectFrom("user").select("roles").where("id", "=", target.id).executeTakeFirst(),
  ).toEqual({ roles: ["klaeger"] });
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(startPageURL);
  await signIn(page, { ...target, roles: ["klaeger"] });
  expect((await page.request.get(`${BASE_PATH}/admin/users`)).status()).toBe(403);
  expect((await page.request.get(`${BASE_PATH}/overview`)).status()).toBe(200);
});

// The court field needs JavaScript, which the administration expects.
test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("administrator can create, edit, grant/revoke admin rights and delete users through the UI", async ({
    page,
    browser,
    users,
    db,
    extraHTTPHeaders,
  }) => {
    const admin = await users.createAdmin();
    await signIn(page, admin);
    await page.goto(`${BASE_PATH}/admin/users`);
    await page.getByRole("link", { name: "Person hinzufügen" }).click();
    const email = users.email();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Managed user");
    await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(email);
    await page.getByRole("checkbox", { name: "Richter", exact: true }).uncheck();
    await page.getByRole("checkbox", { name: "Beklagter", exact: true }).check();
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("alert")).toContainText("Gespeichert");
    const stored = await db
      .selectFrom("user")
      .selectAll()
      .where("email", "=", email)
      .executeTakeFirstOrThrow();
    expect(stored).toMatchObject({ name: "Managed user", roles: ["beklagter"] });
    await expect(page.getByRole("link", editLink(email))).toBeVisible();

    const otherContext = await browser.newContext({ extraHTTPHeaders });
    try {
      const otherPage = await otherContext.newPage();
      await signIn(otherPage, stored);
      expect((await otherPage.request.get(`${BASE_PATH}/admin/users`)).status()).toBe(403);

      await page.getByRole("link", editLink(email)).click();
      await page.getByRole("textbox", { name: "Name", exact: true }).fill("Updated managed user");
      await page.getByRole("checkbox", { name: "Beklagter", exact: true }).uncheck();
      await page.getByRole("checkbox", { name: "Kläger", exact: true }).check();
      await page.getByRole("checkbox", { name: "Administratorrechte" }).check();
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByRole("alert")).toContainText("Gespeichert");
      await expect
        .poll(async () =>
          db
            .selectFrom("user")
            .select(["name", "roles"])
            .where("id", "=", stored.id)
            .executeTakeFirst(),
        )
        .toEqual({ name: "Updated managed user", roles: ["admin", "klaeger"] });
      expect(
        await db.selectFrom("session").select("id").where("userId", "=", stored.id).execute(),
      ).toEqual([]);
      await otherPage.reload();
      await expect(otherPage).toHaveURL(startPageURL);
      await signIn(otherPage, {
        ...stored,
        name: "Updated managed user",
        roles: ["admin", "klaeger"],
      });
      expect((await otherPage.request.get(`${BASE_PATH}/admin/users`)).status()).toBe(200);

      await page.getByRole("link", editLink(email)).click();
      await expect(page.getByRole("checkbox", { name: "Administratorrechte" })).toBeChecked();
      await page.getByRole("checkbox", { name: "Administratorrechte" }).uncheck();
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByRole("alert")).toContainText("Gespeichert");
      await expect
        .poll(async () =>
          db.selectFrom("user").select("roles").where("id", "=", stored.id).executeTakeFirst(),
        )
        .toEqual({ roles: ["klaeger"] });
      expect(
        (await otherPage.request.get(`${BASE_PATH}/admin/users`, { maxRedirects: 0 })).status(),
      ).toBe(302);

      const pendingLink = await issueMagicLink(page.request, email);
      await page.getByRole("link", editLink(email)).click();
      await page.getByRole("button", { name: "Benutzer löschen" }).click();
      await expect(page.getByRole("alert")).toContainText("Gespeichert");
      await expect(page.getByRole("link", editLink(email))).toHaveCount(0);
      expect(
        await db.selectFrom("user").select("id").where("id", "=", stored.id).execute(),
      ).toEqual([]);
      expect(
        await db.selectFrom("session").select("id").where("userId", "=", stored.id).execute(),
      ).toEqual([]);
      expect(
        await db
          .selectFrom("verification")
          .select("id")
          .where(sql<string>`"value"::jsonb ->> 'email'`, "=", email)
          .execute(),
      ).toEqual([]);

      await page.getByRole("link", { name: "Person hinzufügen" }).click();
      await page.getByRole("textbox", { name: "Name", exact: true }).fill("Recreated user");
      await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(email);
      await pickCourt(page, "Biberach an der", "Amtsgericht Biberach an der Riß");
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByRole("link", editLink(email))).toBeVisible();
      const recreated = await db
        .selectFrom("user")
        .select("id")
        .where("email", "=", email)
        .executeTakeFirstOrThrow();
      expect(recreated.id).not.toBe(stored.id);
      await otherPage.goto(pendingLink);
      await expect(otherPage).toHaveURL(/\/\?error=INVALID_TOKEN/);
      await expect(
        otherPage.getByRole("alert").filter({ hasText: "Ihr Anmelde-Link ist abgelaufen." }),
      ).toBeVisible();
    } finally {
      await otherContext.close();
    }
  });
});

// The court field needs JavaScript, which the administration expects.
test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("a new judge gets the court of the domain proposed, and needs one", async ({
    page,
    users,
    db,
  }) => {
    const domain = await users.allowedDomain("D2000");
    await signIn(page, await users.createAdmin());
    await page.goto(`${BASE_PATH}/admin/users/neu`);

    // Without a domain court, the court is missing.
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Judge B");
    await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(users.email());
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Wählen Sie ein Gericht aus.")).toBeVisible();

    // An address on a domain with a court gets that court proposed, and is saved on confirming.
    const email = users.email(domain);
    await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(email);
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("alert")).toContainText("Gericht der Domain vorausgewählt");
    await expect(page.locator('input[name="courtCode"]')).toHaveValue("D2000");
    expect(await db.selectFrom("user").select("id").where("email", "=", email).execute()).toEqual(
      [],
    );
    // The admin may pick another court.
    await pickCourt(page, "Biberach an der", "Amtsgericht Biberach an der Riß");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("alert")).toContainText("Gespeichert");
    const user = await db
      .selectFrom("user")
      .innerJoin("richter", "richter.user_id", "user.id")
      .select(["user.roles", "richter.court_code"])
      .where("user.email", "=", email)
      .executeTakeFirstOrThrow();
    expect(user).toEqual({ roles: ["richter"], court_code: "B2402" });
  });
});

test("the list flags judges without a court", async ({ page, users }) => {
  const judge = await users.create({ roles: ["richter"], courtCode: null });
  await signIn(page, await users.createAdmin());
  await page.goto(`${BASE_PATH}/admin/users`);
  await expect(page.getByRole("row").filter({ hasText: judge.email })).toContainText(
    "Gericht fehlt",
  );
});

// The court field needs JavaScript, which the administration expects.
test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("management validates duplicates, blocks self-removal and rejects cross-origin mutations", async ({
    page,
    users,
    db,
  }) => {
    const admin = await users.createAdmin();
    const user = await users.create();
    await signIn(page, admin);
    await page.goto(`${BASE_PATH}/admin/users`);
    await page.getByRole("link", editLink(admin.email)).click();
    await expect(page.getByRole("checkbox", { name: "Administratorrechte" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Benutzer löschen" })).toHaveCount(0);

    await page.goto(`${BASE_PATH}/admin/users/neu`);
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Duplicate");
    await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(user.email);
    await pickCourt(page, "Biberach an der", "Amtsgericht Biberach an der Riß");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Diese E‑Mail-Adresse ist bereits hinterlegt.",
    );
    expect(
      await db.selectFrom("user").select("id").where("email", "=", user.email).execute(),
    ).toEqual([{ id: user.id }]);

    const invalidForms: Array<[string, Record<string, string>]> = [
      [`/admin/users/${admin.id}`, { intent: "update", name: admin.name, roles: "klaeger" }],
      [`/admin/users/${admin.id}`, { intent: "delete" }],
      ["/admin/users/neu", { name: "Invalid role", email: users.email(), roles: "ADMIN" }],
      [
        "/admin/users/neu",
        { name: "Unknown court", email: users.email(), roles: "richter", courtCode: "Q0000" },
      ],
    ];
    for (const [path, form] of invalidForms) {
      expect((await page.request.post(`${BASE_PATH}${path}`, { form })).status()).toBe(400);
    }
    const crossOrigin = await page.request.post(`${BASE_PATH}/admin/users/${user.id}`, {
      form: { intent: "delete" },
      headers: { Origin: "https://untrusted.example" },
    });
    expect(crossOrigin.status()).toBe(400);
    expect(
      await db.selectFrom("user").select("roles").where("id", "=", admin.id).executeTakeFirst(),
    ).toEqual({ roles: ["admin"] });
    expect(
      await db.selectFrom("user").select("id").where("id", "=", user.id).executeTakeFirst(),
    ).toBeDefined();
  });
});
