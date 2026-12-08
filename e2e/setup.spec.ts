import { BASE_PATH, baseURL, expect, signIn, test } from "./fixtures.ts";

const SETUP = `${BASE_PATH}/einrichtung`;

test("a new judge goes through the setup after signing in, once", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"], setupCompleted: false });
  await signIn(page, judge, { landing: "/einrichtung" });

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Optional: Geben Sie Ihre Verhandlungszeiten und Sitzungstage an",
    }),
  ).toBeVisible();
  const hours = page.getByRole("group", { name: "Verhandlungszeiten - Optional" });
  await hours.getByLabel("Beginn", { exact: true }).fill("08:30");
  await hours.getByLabel("Ende", { exact: true }).fill("17:00");

  // A Sitzungstag from the setup comes back to the setup.
  await page.getByRole("link", { name: "Sitzungstag hinzufügen" }).click();
  await expect(page).toHaveURL(`${baseURL}/einrichtung/sitzungstage/neu`);
  await expect(page.getByText("Einrichtung", { exact: true }).first()).toBeVisible();
  await page.getByRole("radio", { name: "Dienstag" }).check();
  await page.getByLabel("Beginn", { exact: true }).fill("10:00");
  await page.getByLabel("Ende", { exact: true }).fill("15:30");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(`${baseURL}/einrichtung`);
  await expect(
    page
      .getByRole("table", { name: "Sitzungstage" })
      .getByRole("cell", { name: "10:00 bis 15:30" }),
  ).toBeVisible();

  // The times typed before were not saved yet.
  await hours.getByLabel("Beginn", { exact: true }).fill("08:30");
  await hours.getByLabel("Ende", { exact: true }).fill("17:00");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(`${baseURL}/einrichtung/rueckmeldedatum`);

  const days = page.getByRole("spinbutton", { name: "Gewünschte Rückmeldung in Werktagen" });
  await expect(days).toHaveValue("3");
  await days.fill("4");
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page).toHaveURL(`${baseURL}/einrichtung/abgeschlossen`);
  await expect(page.getByRole("heading", { name: "Einrichtung abgeschlossen." })).toBeVisible();
  await page.getByRole("link", { name: "Zur Übersicht" }).click();
  await expect(page).toHaveURL(`${baseURL}/overview`);

  const richter = await db
    .selectFrom("richter")
    .select([
      "hearing_start_time",
      "hearing_end_time",
      "response_working_days",
      "setup_completed_at",
    ])
    .where("user_id", "=", judge.id)
    .executeTakeFirstOrThrow();
  expect(richter).toMatchObject({
    hearing_start_time: "08:30:00",
    hearing_end_time: "17:00:00",
    response_working_days: 4,
  });
  expect(richter.setup_completed_at).toBeInstanceOf(Date);
  expect(
    await db
      .selectFrom("sitzungstag")
      .select(["weekday", "start_time", "end_time"])
      .where("user_id", "=", judge.id)
      .execute(),
  ).toEqual([{ weekday: 2, start_time: "10:00:00", end_time: "15:30:00" }]);

  // Signed in again, the judge lands on the overview, and the settings show what was entered.
  await page.context().clearCookies();
  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/einstellungen`);
  await expect(
    page
      .getByRole("group", { name: "Verhandlungszeiten - Optional" })
      .getByLabel("Beginn", { exact: true }),
  ).toHaveValue("08:30");
  await expect(
    page.getByRole("spinbutton", { name: "Gewünschte Rückmeldung in Werktagen" }),
  ).toHaveValue("4");
});

test("both steps can be skipped with empty fields", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"], setupCompleted: false });
  await signIn(page, judge, { landing: "/einrichtung" });

  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(`${baseURL}/einrichtung/rueckmeldedatum`);
  await page.getByRole("spinbutton", { name: "Gewünschte Rückmeldung in Werktagen" }).fill("");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(`${baseURL}/einrichtung/abgeschlossen`);

  expect(
    await db
      .selectFrom("richter")
      .select(["hearing_start_time", "response_working_days"])
      .where("user_id", "=", judge.id)
      .executeTakeFirstOrThrow(),
  ).toEqual({ hearing_start_time: null, response_working_days: 3 });
  await page.goto(`${BASE_PATH}/overview`);
  await expect(page).toHaveURL(`${baseURL}/overview`);
});

test("the setup shows what is wrong and does not finish", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"], setupCompleted: false });
  await signIn(page, judge, { landing: "/einrichtung" });

  const hours = page.getByRole("group", { name: "Verhandlungszeiten - Optional" });
  await hours.getByLabel("Beginn", { exact: true }).fill("17:00");
  await hours.getByLabel("Ende", { exact: true }).fill("08:30");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("Die Endzeit muss nach der Startzeit liegen.")).toBeVisible();
  await expect(page).toHaveURL(`${baseURL}/einrichtung`);

  await page.goto(`${SETUP}/rueckmeldedatum`);
  await page.getByRole("spinbutton", { name: "Gewünschte Rückmeldung in Werktagen" }).fill("61");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("Bitte geben Sie eine Zahl zwischen 1 und 60 ein.")).toBeVisible();

  // Until it is finished, the overview sends the judge back to the setup.
  await page.goto(`${BASE_PATH}/overview`);
  await expect(page).toHaveURL(`${baseURL}/einrichtung`);
  // Other pages open as they are, such as the settings or a new Terminanfrage.
  await page.goto(`${BASE_PATH}/einstellungen`);
  await expect(page).toHaveURL(`${baseURL}/einstellungen`);
  expect(
    await db
      .selectFrom("richter")
      .select("setup_completed_at")
      .where("user_id", "=", judge.id)
      .executeTakeFirstOrThrow(),
  ).toEqual({ setup_completed_at: null });
});

for (const role of ["klaeger", "beklagter"] as const) {
  test(`a ${role} has no setup`, async ({ page, users }) => {
    await signIn(page, await users.create({ roles: [role] }));
    expect((await page.goto(SETUP))?.status()).toBe(403);
    expect((await page.goto(`${SETUP}/rueckmeldedatum`))?.status()).toBe(403);
  });
}
