import { BASE_PATH, expect, sameOrigin, signIn, test } from "./fixtures.ts";

const ADMIN = `${BASE_PATH}/admin`;
// Every page of the administration that takes a form.
const ADMIN_POSTS: Array<[string, Record<string, string>]> = [
  [ADMIN, { intent: "delete-user", userId: "anyone" }],
  [`${ADMIN}/users/neu/richter`, { email: "judge@example.com", courtCode: "B2402" }],
  [`${ADMIN}/users/neu/admin`, { email: "admin@example.com" }],
  [`${ADMIN}/domains/neu`, { domain: "example.com", courtCode: "B2402" }],
  [`${ADMIN}/users/anyone`, { name: "Escalated", admin: "on", courtCode: "B2402" }],
];

test("anonymous users cannot read protected pages or invoke administration actions", async ({
  request,
  users,
  db,
}) => {
  const user = await users.create();
  for (const path of [ADMIN, `${BASE_PATH}/overview`]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toBe(`${BASE_PATH}/`);
  }
  for (const [path, form] of ADMIN_POSTS) {
    const response = await request.post(path, {
      form: path === ADMIN ? { ...form, userId: user.id } : form,
      maxRedirects: 0,
    });
    expect(response.status(), path).toBe(302);
    expect(response.headers().location, path).toBe(`${BASE_PATH}/`);
  }
  expect(
    await db.selectFrom("user").select("id").where("id", "=", user.id).executeTakeFirst(),
  ).toBeDefined();
});

test("a judge cannot administer users or grant themselves admin rights", async ({
  page,
  users,
  db,
}) => {
  const user = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  await signIn(page, user);
  await expect(
    page.getByRole("navigation", { name: "Bereiche" }).getByText("Administration"),
  ).toHaveCount(0);
  expect((await page.request.get(ADMIN)).status()).toBe(403);
  for (const [path, form] of ADMIN_POSTS) {
    const response = await page.request.post(path, {
      form: path === ADMIN ? { ...form, userId: other.id } : form,
    });
    expect(response.status(), path).toBe(403);
  }
  expect(
    await db.selectFrom("user").select("id").where("id", "=", other.id).executeTakeFirst(),
  ).toBeDefined();
  const escalation = await page.request.post(`${BASE_PATH}/api/auth/update-user`, {
    headers: sameOrigin,
    data: { name: "Escalated", roles: ["admin"] },
  });
  expect(escalation.status()).toBe(400);
  expect(
    await db.selectFrom("user").select("roles").where("id", "=", user.id).executeTakeFirst(),
  ).toEqual({ roles: ["richter"] });
  const profileUpdate = await page.request.post(`${BASE_PATH}/api/auth/update-user`, {
    headers: sameOrigin,
    data: { name: "Updated profile" },
  });
  expect(profileUpdate.status()).toBe(200);
  expect(
    await db.selectFrom("user").select("name").where("id", "=", user.id).executeTakeFirst(),
  ).toEqual({ name: "Updated profile" });
});

test("an administrator who is no judge manages people and domains, but sees no judge's page", async ({
  page,
  users,
}) => {
  const admin = await users.create({ roles: ["admin"] });
  // Signing in leads to the overview, which sends them on to the administration.
  await signIn(page, admin, { landing: "/admin" });
  expect(
    await page.getByRole("navigation", { name: "Bereiche" }).getByRole("link").allTextContents(),
  ).toEqual(["Administration"]);
  for (const path of ["/overview/new", "/kalender", "/kalender-abonnieren", "/einstellungen"]) {
    expect((await page.request.get(`${BASE_PATH}${path}`)).status(), path).toBe(403);
  }
});

test("an administrator who is a judge sees both", async ({ page, users }) => {
  const admin = await users.create({ roles: ["admin", "richter"] });
  await signIn(page, admin);
  await page.goto(`${BASE_PATH}/overview`);
  await expect(page).toHaveURL(`${BASE_PATH}/overview`);
  expect(
    await page.getByRole("navigation", { name: "Bereiche" }).getByRole("link").allTextContents(),
  ).toEqual(["Übersicht", "Kalender", "Kalender abonnieren", "Einstellungen", "Administration"]);
  expect((await page.request.get(ADMIN)).status()).toBe(200);
});
