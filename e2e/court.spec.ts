import type { Page } from "@playwright/test";

import { BASE_PATH, expect, pickCourt, signIn, test, saveSlot } from "./fixtures.ts";

// Dates relative to today so the "no past dates" rule never makes this test age badly, in the
// form of a native date input.
function inDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

async function addSlot(page: Page, daysFromToday: number) {
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
  await field(page, "Datum").fill(inDays(daysFromToday));
  await field(page, "Beginn").fill("09:00");
  await field(page, "Ende").fill("11:00");
  await saveSlot(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "Geben Sie die Verhandlungsdaten an" }),
  ).toBeVisible();
}

// The court field needs JavaScript, which the administration expects.
test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("an administrator assigns a judge's court, which the judge's Terminanfragen take", async ({
    page,
    browser,
    extraHTTPHeaders,
    users,
    db,
  }) => {
    // The administrator adds the judge with a court.
    const admin = await users.createAdmin();
    await signIn(page, admin);
    await page.goto(`${BASE_PATH}/admin/users/neu`);
    const email = users.email();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Judge A");
    await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill(email);
    await pickCourt(page, "Biberach an der", "Amtsgericht Biberach an der Riß");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("alert")).toContainText("Gespeichert");
    const judge = await db
      .selectFrom("user")
      .select(["id", "name", "email", "roles"])
      .where("email", "=", email)
      .executeTakeFirstOrThrow();
    expect(judge.roles).toEqual(["richter"]);
    const row = page.getByRole("row").filter({ hasText: email });
    await expect(row).toContainText("Amtsgericht Biberach an der Riß");

    // Only the administration needs JavaScript; the judge's pages work without it.
    const judgeContext = await browser.newContext({ extraHTTPHeaders, javaScriptEnabled: false });
    try {
      const judgePage = await judgeContext.newPage();
      // A new judge starts with the setup (Einrichtung).
      await signIn(judgePage, judge, { landing: "/einrichtung" });

      // The settings do not show the court, and offer no way to change it.
      await judgePage.goto(`${BASE_PATH}/einstellungen`);
      await expect(judgePage.getByText(/Ihr Gericht/)).toHaveCount(0);
      await expect(judgePage.getByRole("combobox")).toHaveCount(0);

      // A new Terminanfrage does not show it either.
      await judgePage.goto(`${BASE_PATH}/overview/new`);
      await expect(judgePage.getByRole("textbox", { name: "Aktenzeichen" })).toBeVisible();
      await expect(judgePage.getByText("Amtsgericht Biberach an der Riß")).toHaveCount(0);
      await expect(judgePage.getByRole("combobox", { name: "Gericht" })).toHaveCount(0);
      await expect(judgePage.getByRole("button", { name: "Gericht ändern" })).toHaveCount(0);
      await judgePage.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 1/26");
      await addSlot(judgePage, 7);
      await addSlot(judgePage, 8);
      await judgePage.getByRole("button", { name: "Weiter" }).click();
      const verhandlungsdaten = judgePage.getByRole("group", {
        name: "Verhandlungsdaten",
        exact: true,
      });
      await expect(verhandlungsdaten.getByText("Amtsgericht Biberach an der Riß")).toBeVisible();
      await judgePage.getByRole("button", { name: "Terminanfrage erstellen" }).click();
      await expect(judgePage).toHaveURL(/\/overview\/[^/]+\/created$/);
      const sentId = new URL(judgePage.url()).pathname.split("/").at(-2)!;

      // A second Terminanfrage stays a draft.
      await judgePage.goto(`${BASE_PATH}/overview/new`);
      await judgePage.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 2/26");
      await judgePage.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
      const draftId = judgePage.url().split("/overview/")[1]!.split("/")[0]!;

      // The administrator moves the judge to another court.
      await page.goto(`${BASE_PATH}/admin/users`);
      await page.getByRole("link", { name: `${email} bearbeiten` }).click();
      await expect(page.locator('input[name="courtCode"]')).toHaveValue("B2402");
      await pickCourt(page, "Oberlandesgericht Mün", "Oberlandesgericht München");
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByRole("alert")).toContainText("Gespeichert");
      await expect(page.getByRole("row").filter({ hasText: email })).toContainText(
        "Oberlandesgericht München",
      );

      // The draft moved with the judge; the sent Terminanfrage keeps its court.
      const courts = await db
        .selectFrom("appointment")
        .select(["id", "court_code"])
        .where("id", "in", [sentId, draftId])
        .execute();
      expect(Object.fromEntries(courts.map(({ id, court_code }) => [id, court_code]))).toEqual({
        [sentId]: "B2402",
        [draftId]: "D2000",
      });
      expect(
        await db
          .selectFrom("richter")
          .select("court_code")
          .where("user_id", "=", judge.id)
          .executeTakeFirstOrThrow(),
      ).toEqual({ court_code: "D2000" });

      // Taking the role richter away keeps the court for when it comes back.
      await page.getByRole("link", { name: `${email} bearbeiten` }).click();
      await page.getByRole("checkbox", { name: "Richter", exact: true }).uncheck();
      await page.getByRole("checkbox", { name: "Kläger", exact: true }).check();
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByRole("alert")).toContainText("Gespeichert");
      expect(
        await db
          .selectFrom("richter")
          .select("court_code")
          .where("user_id", "=", judge.id)
          .executeTakeFirstOrThrow(),
      ).toEqual({ court_code: "D2000" });
    } finally {
      await judgeContext.close();
    }
  });
});

test("a judge without a court cannot go on to the review", async ({ page, users }) => {
  const judge = await users.create({ roles: ["richter"], courtCode: null });
  await signIn(page, judge);

  await page.goto(`${BASE_PATH}/overview/new`);
  const notice =
    "Ihnen ist noch kein Gericht zugeordnet. Bitte wenden Sie sich an die Administration.";
  // Nothing is said before the judge tries to go on.
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 3/26");
  await addSlot(page, 7);
  await addSlot(page, 8);
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Geben Sie die Verhandlungsdaten an" }),
  ).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: notice })).toBeVisible();

  // Nor straight to the review.
  const id = new URL(page.url()).searchParams.get("entwurf")!;
  await page.goto(`${BASE_PATH}/overview/${id}/confirm`);
  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));

  await page.goto(`${BASE_PATH}/einstellungen`);
  await expect(page.getByText(notice)).toHaveCount(0);
});

test("the page to change the court of a draft is gone", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await db
    .insertInto("appointment")
    .values({ user_id: judge.id, aktenzeichen: "574 C 4/26", status: "draft", court_code: "B2402" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await signIn(page, judge);
  expect((await page.request.get(`${BASE_PATH}/overview/${id}/gericht`)).status()).toBe(404);
});
