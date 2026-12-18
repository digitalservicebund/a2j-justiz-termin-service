import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

const ADMIN = `${BASE_PATH}/admin`;
// Every page of the administration that takes a form.
const ADMIN_POSTS: Array<[string, Record<string, string>]> = [
  [ADMIN, { intent: "delete-user", userId: "anyone" }],
  [`${ADMIN}/users/neu/richter`, { email: "judge@example.com", courtCode: "B2402" }],
  [`${ADMIN}/users/neu/admin`, { email: "admin@example.com" }],
  [`${ADMIN}/domains/neu`, { domain: "example.com", courtCode: "B2402" }],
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
    data: { name: "Escalated", roles: ["admin"] },
  });
  expect(escalation.status()).toBe(400);
  expect(
    await db.selectFrom("user").select("roles").where("id", "=", user.id).executeTakeFirst(),
  ).toEqual({ roles: ["richter"] });
  const profileUpdate = await page.request.post(`${BASE_PATH}/api/auth/update-user`, {
    data: { name: "Updated profile" },
  });
  expect(profileUpdate.status()).toBe(200);
  expect(
    await db.selectFrom("user").select("name").where("id", "=", user.id).executeTakeFirst(),
  ).toEqual({ name: "Updated profile" });
});

test("admin-only users can manage users", async ({ page, users }) => {
  const admin = await users.create({ roles: ["admin"] });
  await signIn(page, admin);
  expect((await page.request.get(ADMIN)).status()).toBe(200);
});
