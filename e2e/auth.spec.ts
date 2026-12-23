import { magicLinkEmail } from "../app/adapters/users/users.server.ts";
import {
  BASE_PATH,
  baseURL,
  expect,
  issueMagicLink,
  LINK_REQUESTED,
  messages,
  signIn,
  startPageURL,
  test,
} from "./fixtures.ts";

test("landing-page login proves email ownership, creates a session, and logout revokes it", async ({
  page,
  request,
  users,
  db,
}) => {
  const user = await users.create();
  const link = await signIn(page, user);
  const stored = await db
    .selectFrom("user")
    .selectAll()
    .where("id", "=", user.id)
    .executeTakeFirstOrThrow();
  expect(stored.emailVerified).toBe(true);
  const sessions = await db
    .selectFrom("session")
    .selectAll()
    .where("userId", "=", user.id)
    .execute();
  expect(sessions).toHaveLength(1);
  expect(sessions[0]!.expiresAt.getTime() - sessions[0]!.createdAt.getTime()).toBeCloseTo(
    24 * 60 * 60 * 1000,
    -3,
  );
  const cookies = await page.context().cookies();
  const sessionCookie = cookies.find((cookie) => cookie.name.endsWith("session_token"));
  expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });

  expect((await page.request.get(`${BASE_PATH}/?index&intent=logout`)).status()).toBe(200);
  expect(
    (
      await page.request.post(`${BASE_PATH}/?index`, {
        form: { intent: "logout" },
        headers: { Origin: "https://untrusted.example" },
      })
    ).status(),
  ).toBe(400);
  expect(
    await db.selectFrom("session").select("id").where("userId", "=", user.id).execute(),
  ).toHaveLength(1);

  const replay = await request.get(link, { maxRedirects: 0 });
  expect(replay.status()).toBe(302);
  expect(replay.headers().location).toContain("error=INVALID_TOKEN");

  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(startPageURL);
  expect(
    await db.selectFrom("session").select("id").where("userId", "=", user.id).execute(),
  ).toEqual([]);
  const staleCookie = await request.get(`${BASE_PATH}/overview`, {
    headers: { Cookie: cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ") },
    maxRedirects: 0,
  });
  expect(staleCookie.status()).toBe(302);
  expect(staleCookie.headers().location).toBe(`${BASE_PATH}/`);
});

test("unknown addresses get the same answer as known ones, but no email or account", async ({
  page,
  request,
  users,
  db,
}) => {
  const email = users.email();
  const known = await users.create();
  const answers: string[] = [];
  for (const address of [email, known.email]) {
    await page.goto(`${BASE_PATH}/`);
    await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(address);
    await page.getByRole("button", { name: "Anmelden", exact: true }).click();
    await expect(page.getByRole("status")).toContainText(LINK_REQUESTED);
    await expect(page.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveValue(address);
    await expect(page.getByRole("textbox", { name: "E‑Mail-Adresse" })).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
    answers.push(await page.getByRole("status").innerText());
  }
  expect(answers[0]).toBe(answers[1]);
  await expect(page.getByRole("link", { name: "a2j-jts@digitalservice.bund.de" })).toHaveAttribute(
    "href",
    "mailto:a2j-jts@digitalservice.bund.de",
  );
  // The mails go out in the background; once the known address has its link, the unknown one
  // would have had one too.
  await expect.poll(async () => (await messages(request, known.email)).length).toBe(1);
  expect(await messages(request, email)).toEqual([]);
  expect(await db.selectFrom("user").select("id").where("email", "=", email).execute()).toEqual([]);

  // The public API answers the same way for every address too.
  for (const address of [email, known.email]) {
    const response = await request.post(`${BASE_PATH}/api/auth/sign-in/magic-link`, {
      data: { email: address },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: true });
  }
  await expect.poll(async () => (await messages(request, known.email)).length).toBe(2);
  expect(await messages(request, email)).toEqual([]);
  expect(await db.selectFrom("user").select("id").where("email", "=", email).execute()).toEqual([]);
});

test("invalid addresses are rejected with an error and keep what was typed", async ({
  page,
  request,
}) => {
  await page.goto(`${BASE_PATH}/`);
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill("person@host");
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.locator("#login-email-error")).toHaveText(
    "Bitte geben Sie eine gültige E‑Mail-Adresse ein.",
  );
  await expect(page.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveValue("person@host");
  await expect(page.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );

  const invalidForms: Array<Record<string, string>> = [
    { role: "RICHTER" },
    { email: "" },
    { email: "invalid" },
  ];
  for (const form of invalidForms) {
    const invalid = await request.post(`${BASE_PATH}/?index`, { form });
    expect(invalid.status()).toBe(400);
    expect(invalid.headers()["set-cookie"]).toBeUndefined();
  }
});

test("mixed-case email resolves to the provisioned address and tokens are hashed and expire", async ({
  page,
  request,
  users,
  db,
}) => {
  const user = await users.create();
  await signIn(page, user, { uppercase: true });
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(startPageURL);
  const link = await issueMagicLink(request, user.email);
  const token = new URL(link).searchParams.get("token");
  expect(token).toBeTruthy();
  const pending = await db
    .selectFrom("verification")
    .selectAll()
    .where(magicLinkEmail, "=", user.email)
    .execute();
  expect(pending).toHaveLength(1);
  expect(pending[0]!.identifier).toMatch(/^magic-link:/);
  expect(pending[0]!.identifier).not.toContain(token);
  expect(pending[0]!.value).not.toContain(token);
  expect(pending[0]!.expiresAt.getTime() - pending[0]!.createdAt.getTime()).toBeCloseTo(
    300_000,
    -3,
  );
  await db
    .updateTable("verification")
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where("id", "=", pending[0]!.id)
    .execute();
  await page.goto(link);
  await expect(page).toHaveURL(/\/\?error=/);
  await expect(
    page.getByRole("alert").filter({ hasText: "Ihr Anmelde-Link ist abgelaufen." }),
  ).toBeVisible();
  expect(
    await db.selectFrom("session").select("id").where("userId", "=", user.id).execute(),
  ).toEqual([]);

  await page.goto(
    `${BASE_PATH}/api/auth/magic-link/verify?token=invalid&errorCallbackURL=${BASE_PATH}/`,
  );
  await expect(page).toHaveURL(/\/\?error=INVALID_TOKEN/);
  await expect(
    page.getByRole("alert").filter({ hasText: "Ihr Anmelde-Link ist abgelaufen." }),
  ).toBeVisible();
});

const TOO_MANY_REQUESTS =
  "Es wurden zu viele Anfragen gestellt. Bitte versuchen Sie es in einigen Minuten erneut.";

test("an address gets at most five links in 15 minutes, and the answer does not change", async ({
  page,
  request,
  users,
}) => {
  const user = await users.create();
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await request.post(`${BASE_PATH}/api/auth/sign-in/magic-link`, {
      data: { email: user.email },
    });
    expect(response.status()).toBe(200);
  }
  await expect.poll(async () => (await messages(request, user.email)).length).toBe(5);

  // The sixth request, through the form, gets the usual answer, but no mail.
  await page.goto(`${BASE_PATH}/`);
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(user.email);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(LINK_REQUESTED);
  // Mails go out in the background; once another address has its link, a sixth would be there.
  const other = await users.create();
  await issueMagicLink(request, other.email);
  expect(await messages(request, user.email)).toHaveLength(5);
});

test("one IP address can request 20 links in 10 minutes, through the form and the API", async ({
  page,
  request,
  users,
}) => {
  // Different addresses, so that the limit per address does not get in the way.
  for (let attempt = 0; attempt < 20; attempt++) {
    const response = await request.post(`${BASE_PATH}/?index`, {
      form: { email: users.email() },
    });
    expect(response.status()).toBe(200);
  }
  const api = await request.post(`${BASE_PATH}/api/auth/sign-in/magic-link`, {
    data: { email: users.email() },
  });
  expect(api.status()).toBe(429);

  await page.goto(`${BASE_PATH}/`);
  await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(users.email());
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(TOO_MANY_REQUESTS);
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("one IP address can open 20 sign-in links a minute, then the start page says so", async ({
  page,
  request,
}) => {
  const verify = `${BASE_PATH}/api/auth/magic-link/verify?token=invalid&errorCallbackURL=${BASE_PATH}/`;
  for (let attempt = 0; attempt < 20; attempt++) {
    const response = await request.get(verify, { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toContain("error=INVALID_TOKEN");
  }
  await page.goto(verify);
  await expect(page).toHaveURL(`${baseURL}/?error=RATE_LIMITED`);
  await expect(page.getByRole("alert")).toContainText(TOO_MANY_REQUESTS);
  await expect(page.getByText("Ihr Anmelde-Link ist abgelaufen.")).toHaveCount(0);
});
