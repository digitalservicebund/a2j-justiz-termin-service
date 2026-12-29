import { execFileSync } from "node:child_process";

import { AUTH_BASE_PATH } from "../app/lib/web/base-path.ts";
import {
  BASE_PATH,
  baseURL,
  expect,
  passSecondFactor,
  sameOrigin,
  secondFactorSecret,
  signIn,
  test,
} from "./fixtures.ts";
import { totp } from "./totp.ts";

// The administration asks administrators for a second factor once per session (ADR 19).

const setupURL = `${baseURL}/admin/zwei-faktor/einrichten`;
const codeURL = `${baseURL}/admin/zwei-faktor`;
const setupHeading = { level: 1, name: "Richten Sie einen zweiten Faktor ein" } as const;
const codeHeading = { level: 1, name: "Bestätigen Sie Ihre Anmeldung" } as const;

test("an administrator sets up the second factor, then enters a code in each new session", async ({
  page,
  browser,
  users,
  db,
}) => {
  const admin = await users.createAdmin();
  await signIn(page, admin, { secondFactor: false });

  // Every page of the administration leads to the setup first, and the setup shows the same
  // secret when it is opened again.
  for (const path of ["/admin", "/admin/users/neu/admin", "/admin/domains/neu"]) {
    await page.goto(`${BASE_PATH}${path}`);
    await expect(page).toHaveURL(setupURL);
  }
  await expect(page.getByRole("heading", setupHeading)).toBeVisible();
  await expect(page.getByRole("img", { name: "QR-Code für die Authenticator-App" })).toBeVisible();
  const shown = await page.locator(".second-factor__secret").textContent();
  await page.reload();
  expect(await page.locator(".second-factor__secret").textContent()).toBe(shown);
  const secret = shown!.replace(/\s/g, "");

  await page.getByRole("textbox", { name: "Code" }).fill("12345");
  await page.getByRole("button", { name: "Einrichten" }).click();
  await expect(page.getByText("Geben Sie den 6-stelligen Code")).toBeVisible();
  await page.getByRole("textbox", { name: "Code" }).fill(totp(secret, { offset: 10 }));
  await page.getByRole("button", { name: "Einrichten" }).click();
  await expect(page.getByText("Der Code ist falsch oder abgelaufen")).toBeVisible();

  await page.getByRole("textbox", { name: "Code" }).fill(totp(secret));
  await page.getByRole("button", { name: "Einrichten" }).click();
  await expect(page).toHaveURL(`${baseURL}/admin`);
  await expect(page.getByRole("heading", { level: 2, name: "Personen" })).toBeVisible();
  // The setup is done: its page goes on to the administration and shows the secret no more.
  await page.goto(setupURL);
  await expect(page).toHaveURL(`${baseURL}/admin`);
  expect(
    await db
      .selectFrom("user")
      .select("twoFactorEnabled")
      .where("id", "=", admin.id)
      .executeTakeFirst(),
  ).toEqual({ twoFactorEnabled: true });

  // A new session asks for a code, not for a new setup. The judge's pages need none.
  const other = await browser.newPage();
  await signIn(other, admin, { secondFactor: false });
  await expect(other).toHaveURL(`${baseURL}/overview`);
  await other.goto(`${BASE_PATH}/admin`);
  await expect(other).toHaveURL(codeURL);
  await expect(other.getByRole("heading", codeHeading)).toBeVisible();
  await other.getByRole("textbox", { name: "Code" }).fill(totp(secret));
  await other.getByRole("button", { name: "Bestätigen" }).click();
  await expect(other).toHaveURL(`${baseURL}/admin`);
  await other.close();
});

test("the plugin's endpoints are not reachable over HTTP", async ({ page, users }) => {
  const admin = await users.createAdmin();
  await signIn(page, admin);
  for (const path of [
    "/two-factor/enable",
    "/two-factor/disable",
    "/two-factor/get-totp-uri",
    "/two-factor/verify-totp",
    "/two-factor/generate-backup-codes",
    "/two-factor/verify-backup-code",
  ]) {
    const response = await page.request.post(`${AUTH_BASE_PATH}${path}`, {
      headers: sameOrigin,
      data: { code: "123456" },
    });
    expect(response.status(), path).toBe(404);
  }
  // The factor is still there and still works.
  await page.context().clearCookies();
  await signIn(page, admin);
});

test("too many wrong codes lock the factor, even for the right code", async ({ page, users }) => {
  const admin = await users.createAdmin();
  await signIn(page, admin);
  const secret = secondFactorSecret(admin.email)!;
  await page.context().clearCookies();
  await signIn(page, admin, { secondFactor: false });
  await page.goto(`${BASE_PATH}/admin`);
  await expect(page).toHaveURL(codeURL);

  const field = page.getByRole("textbox", { name: "Code" });
  const confirm = page.getByRole("button", { name: "Bestätigen" });
  for (let attempt = 1; attempt < 5; attempt++) {
    await field.fill(totp(secret, { offset: 10 }));
    await confirm.click();
    await expect(page.getByText("Der Code ist falsch oder abgelaufen")).toBeVisible();
  }
  await field.fill(totp(secret, { offset: 10 }));
  await confirm.click();
  await expect(page.getByText("Sie haben zu oft einen falschen Code eingegeben")).toBeVisible();
  await field.fill(totp(secret));
  await confirm.click();
  await expect(page.getByText("Sie haben zu oft einen falschen Code eingegeben")).toBeVisible();
  await expect(page).toHaveURL(codeURL);
});

test("another administrator resets a lost factor, and its owner sets up a new one", async ({
  page,
  browser,
  users,
  db,
}) => {
  const owner = await users.createAdmin();
  await signIn(page, owner);
  const oldSecret = secondFactorSecret(owner.email);

  const colleague = await users.createAdmin();
  const other = await browser.newPage();
  await signIn(other, colleague, { landing: `/admin/users/${owner.id}` });
  const section = other.getByRole("region", { name: "Zweiter Faktor" });
  await expect(section).toContainText("Eingerichtet.");
  await section.getByRole("button", { name: "Zweiten Faktor zurücksetzen" }).click();
  await expect(section).toContainText("Noch nicht eingerichtet.");
  // Nobody resets their own: the own page shows no such section.
  await other.goto(`${BASE_PATH}/admin/users/${colleague.id}`);
  await expect(other.getByRole("region", { name: "Zweiter Faktor" })).toHaveCount(0);
  await other.close();

  // The owner's session lost what it proved: the administration asks for the setup again.
  await page.goto(`${BASE_PATH}/admin`);
  await expect(page).toHaveURL(setupURL);
  await passSecondFactor(page, owner);
  expect(secondFactorSecret(owner.email)).not.toBe(oldSecret);
  expect(
    await db.selectFrom("twoFactor").select("verified").where("userId", "=", owner.id).execute(),
  ).toEqual([{ verified: true }]);
});

test("taking the role admin away removes the factor", async ({ page, users, db }) => {
  const person = await users.createAdmin();
  await signIn(page, person);
  await page.context().clearCookies();
  await signIn(page, await users.createAdmin(), { landing: `/admin/users/${person.id}` });

  await page.getByRole("checkbox", { name: "Admin" }).uncheck();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(`${baseURL}/admin`);
  expect(
    await db.selectFrom("twoFactor").select("id").where("userId", "=", person.id).execute(),
  ).toEqual([]);
});

test("the CLI resets the factor", async ({ page, users }) => {
  const admin = await users.createAdmin();
  await signIn(page, admin);
  execFileSync(process.execPath, ["scripts/reset-second-factor.ts", "--email", admin.email]);
  await page.goto(`${BASE_PATH}/admin`);
  await expect(page).toHaveURL(setupURL);
  expect(() =>
    execFileSync(process.execPath, ["scripts/reset-second-factor.ts", "--email", "x@example.com"], {
      stdio: "pipe",
    }),
  ).toThrow();
});
