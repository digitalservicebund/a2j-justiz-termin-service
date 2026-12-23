import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";

import {
  BASE_PATH,
  baseURL,
  expect,
  issueMagicLink,
  LINK_REQUESTED,
  messages,
  readMagicLink,
  pickCourt,
  signIn,
  test,
} from "./fixtures.ts";

function addDomain(...args: string[]) {
  return execFileSync(process.execPath, ["scripts/add-domain.ts", ...args], { stdio: "pipe" });
}

async function requestLink(page: Page, email: string) {
  await page.goto(`${BASE_PATH}/`);
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(email);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
}

test("an address on an allowed domain signs up with a verified magic link", async ({
  page,
  request,
  users,
  db,
}) => {
  const domain = await users.allowedDomain();
  const email = users.email(domain);
  await requestLink(page, email);
  await expect(page.getByRole("status")).toContainText(LINK_REQUESTED);
  await expect(page.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveValue(email);
  // The account only exists once the link was opened.
  expect(await db.selectFrom("user").select("id").where("email", "=", email).execute()).toEqual([]);

  await page.getByRole("button", { name: "Anmelde-Link erneut senden" }).click();
  await expect.poll(async () => (await messages(request, email)).length).toBe(2);

  await page.goto(await readMagicLink(request, email));
  // A new judge starts with the setup (Einrichtung).
  await expect(page).toHaveURL(`${baseURL}/einrichtung`);
  const user = await db
    .selectFrom("user")
    .select(["name", "email", "emailVerified", "roles"])
    .where("email", "=", email)
    .executeTakeFirstOrThrow();
  expect(user).toEqual({
    name: email.split("@")[0],
    email,
    emailVerified: true,
    roles: ["richter"],
  });
  expect((await page.request.get(`${BASE_PATH}/admin`)).status()).toBe(403);
});

test("a new user gets the court of the domain, also after the domain's court changed", async ({
  page,
  request,
  users,
  db,
}) => {
  const domain = await users.allowedDomain("B2402");
  const first = users.email(domain);
  await page.goto(await issueMagicLink(request, first));
  await expect(page).toHaveURL(`${baseURL}/einrichtung`);

  // A new court applies to the next new user only.
  await db
    .updateTable("allowed_domain")
    .set({ court_code: "D2000" })
    .where("domain", "=", domain)
    .execute();
  await page.context().clearCookies();
  const second = users.email(domain);
  await page.goto(await issueMagicLink(request, second));
  await expect(page).toHaveURL(`${baseURL}/einrichtung`);

  const courts = await db
    .selectFrom("user")
    .select(["user.email", "user.court_code"])
    .where("user.email", "in", [first, second])
    .execute();
  expect(Object.fromEntries(courts.map(({ email, court_code }) => [email, court_code]))).toEqual({
    [first]: "B2402",
    [second]: "D2000",
  });
});

test("a domain without a court lets nobody sign up, like any other domain", async ({
  page,
  request,
  users,
  db,
}) => {
  const domain = await users.allowedDomain();
  await db
    .updateTable("allowed_domain")
    .set({ court_code: null })
    .where("domain", "=", domain)
    .execute();
  const email = users.email(domain);
  const other = users.email();

  // Both get the answer every address gets, and no mail.
  for (const address of [email, other]) {
    await requestLink(page, address);
    await expect(page.getByRole("status")).toContainText(LINK_REQUESTED);
  }
  const response = await request.post(`${BASE_PATH}/api/auth/sign-in/magic-link`, {
    data: { email },
  });
  expect(response.status()).toBe(200);
  expect(await messages(request, email)).toEqual([]);
  expect(await db.selectFrom("user").select("id").where("email", "=", email).execute()).toEqual([]);
});

test("the API only sends links to provisioned users and allowed domains", async ({
  request,
  users,
}) => {
  const allowed = users.email(await users.allowedDomain());
  const other = users.email();
  await issueMagicLink(request, allowed);
  const response = await request.post(`${BASE_PATH}/api/auth/sign-in/magic-link`, {
    data: { email: other },
  });
  expect(response.status()).toBe(200);
  expect(await messages(request, other)).toEqual([]);
});

test("a link for an address whose domain was removed meanwhile creates no account", async ({
  page,
  request,
  users,
  db,
}) => {
  const domain = await users.allowedDomain();
  const email = users.email(domain);
  const link = await issueMagicLink(request, email);
  await db.deleteFrom("allowed_domain").where("domain", "=", domain).execute();
  await page.goto(link);
  await expect(page).toHaveURL(/\/\?error=/);
  await expect(
    page.getByRole("alert").filter({ hasText: "Ihr Anmelde-Link ist abgelaufen." }),
  ).toBeVisible();
  expect(await db.selectFrom("user").select("id").where("email", "=", email).execute()).toEqual([]);
});

test("a provisioned user outside the allowed domains keeps signing in", async ({
  page,
  request,
  users,
}) => {
  const user = await users.create();
  await requestLink(page, user.email);
  await expect(page.getByRole("status")).toContainText(LINK_REQUESTED);
  await expect.poll(async () => (await messages(request, user.email)).length).toBe(1);
});

// The court field needs JavaScript, which the administration expects.
test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("an administrator can allow domains with a court and remove them", async ({
    page,
    users,
    db,
  }) => {
    const admin = await users.createAdmin();
    await signIn(page, admin);
    await page.goto(`${BASE_PATH}/admin`);
    const domain = `e2e-${randomUUID()}.example.com`;
    users.domains.add(domain);
    const stored = () =>
      db
        .selectFrom("allowed_domain")
        .select(["domain", "court_code"])
        .where("domain", "=", domain)
        .execute();

    await page.getByRole("link", { name: "Domain hinzufügen" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wie lautet die Domain?");
    // No court is picked beforehand.
    await expect(page.getByRole("combobox", { name: "Gericht" })).toHaveValue("");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Geben Sie eine Domain an", { exact: true })).toBeVisible();
    await expect(page.getByText("Wählen Sie ein Gericht aus", { exact: true })).toBeVisible();

    await page.getByRole("textbox", { name: "Domain" }).fill(` ${domain.toUpperCase()} `);
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Wählen Sie ein Gericht aus", { exact: true })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Domain" })).toHaveValue(
      ` ${domain.toUpperCase()} `,
    );
    await pickCourt(page, "Biberach an der", "Amtsgericht Biberach an der Riß");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page).toHaveURL(`${baseURL}/admin`);
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await stored()).toEqual([{ domain, court_code: "B2402" }]);
    const row = page.getByRole("row").filter({ hasText: domain });
    await expect(row).toContainText("Amtsgericht Biberach an der Riß");

    await page.getByRole("link", { name: "Domain hinzufügen" }).click();
    await page.getByRole("textbox", { name: "Domain" }).fill(domain);
    await pickCourt(page, "Biberach an der", "Amtsgericht Biberach an der Riß");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Diese Domain existiert bereits", { exact: true })).toBeVisible();

    await page.getByRole("textbox", { name: "Domain" }).fill("person@example.com");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByText("Geben Sie eine gültige Domain an", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Abbrechen" }).click();
    await expect(page).toHaveURL(`${baseURL}/admin`);
    await page.getByRole("combobox", { name: "Rolle" }).selectOption("admin");
    await expect(page).toHaveURL(/rolle=admin/);
    // The trash icon asks first; Escape closes the dialog without deleting.
    const trash = row.getByRole("button", { name: `${domain} entfernen` });
    const dialog = page.getByRole("dialog", { name: "Domain löschen?" });
    await trash.click();
    await expect(dialog).toContainText(`Personen mit einer E‑Mail-Adresse bei ${domain}`);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(await stored()).toEqual([{ domain, court_code: "B2402" }]);
    await trash.click();
    await dialog.getByRole("button", { name: "Endgültig löschen" }).click();
    // The page comes back with the same sorting and filter.
    await expect(page).toHaveURL(new RegExp(`^${baseURL}/admin\\?.*rolle=admin`));
    await expect(page.getByRole("heading", { level: 2, name: "Domains" })).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await stored()).toEqual([]);

    const crossOrigin = await page.request.post(`${BASE_PATH}/admin/domains/neu`, {
      form: { domain, courtCode: "B2402" },
      headers: { Origin: "https://untrusted.example" },
    });
    expect(crossOrigin.status()).toBe(400);
    expect(await stored()).toEqual([]);
  });
});

// The selects apply as soon as one changes, which needs JavaScript.
// The buttons open and close the dialog with invoker commands, so asking before deleting works
// without JavaScript too, as long as the page has not hydrated yet.
test("without JavaScript the trash icon still asks before it deletes a domain", async ({
  page,
  users,
  db,
}) => {
  const admin = await users.createAdmin();
  const domain = `e2e-${randomUUID()}.example.com`;
  users.domains.add(domain);
  await db.insertInto("allowed_domain").values({ domain, court_code: "B2402" }).execute();
  const stored = () =>
    db.selectFrom("allowed_domain").select("domain").where("domain", "=", domain).execute();
  await signIn(page, admin);
  await page.goto(`${BASE_PATH}/admin`);

  const trash = page
    .getByRole("row")
    .filter({ hasText: domain })
    .getByRole("button", { name: `${domain} entfernen` });
  const dialog = page.getByRole("dialog", { name: "Domain löschen?" });
  await trash.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Abbrechen" })).toBeFocused();
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await expect(dialog).toBeHidden();
  expect(await stored()).toEqual([{ domain }]);

  await trash.click();
  await dialog.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page.getByRole("row").filter({ hasText: domain })).toHaveCount(0);
  expect(await stored()).toEqual([]);
});

test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("the domains are sorted from A to Z unless the administrator picks Z to A", async ({
    page,
    users,
  }) => {
    const first = await users.allowedDomain();
    const second = await users.allowedDomain();
    const [low, high] = [first, second].sort((a, b) => a.localeCompare(b, "de"));
    await signIn(page, await users.createAdmin());
    await page.goto(`${BASE_PATH}/admin`);
    const domains = page.getByRole("region", { name: "Domains" });
    const order = async () =>
      (await domains.getByRole("row").allTextContents()).filter(
        (text) => text.includes(low!) || text.includes(high!),
      );
    expect((await order())[0]).toContain(low);

    await domains.getByRole("combobox", { name: "Sortieren" }).selectOption("z-a");
    await expect(page).toHaveURL(/domain-sortierung=z-a/);
    // The URL changes before the list is drawn again, so wait for the new order.
    await expect.poll(async () => (await order())[0]).toContain(high);
  });
});

test("only administrators can manage domains", async ({ page, request, users }) => {
  const anonymous = await request.get(`${BASE_PATH}/admin/domains/neu`, { maxRedirects: 0 });
  expect(anonymous.status()).toBe(302);
  await signIn(page, await users.create());
  expect((await page.request.get(`${BASE_PATH}/admin/domains/neu`)).status()).toBe(403);
  const create = await page.request.post(`${BASE_PATH}/admin/domains/neu`, {
    form: { domain: "example.org", courtCode: "B2402" },
  });
  expect(create.status()).toBe(403);
});

test("the CLI allows a domain with a court once and rejects duplicates and invalid input", async ({
  users,
  db,
}) => {
  const domain = `e2e-${randomUUID()}.example.com`;
  users.domains.add(domain);
  expect(() => addDomain("--domain", domain)).toThrow();
  expect(() => addDomain("--domain", domain, "--court", "Q0000")).toThrow();
  addDomain("--domain", domain.toUpperCase(), "--court", "B2402");
  expect(
    await db
      .selectFrom("allowed_domain")
      .select(["domain", "court_code"])
      .where("domain", "=", domain)
      .execute(),
  ).toEqual([{ domain, court_code: "B2402" }]);
  expect(() => addDomain("--domain", domain, "--court", "B2402")).toThrow();
  expect(() => addDomain("--domain", "person@example.com", "--court", "B2402")).toThrow();
});
