import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

test("a judge has native date and time inputs, and no setting to change that", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: judge.id,
      aktenzeichen: "574 C 1/26",
      court_code: "B2402",
      status: "draft",
      min_duration_minutes: 60,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await signIn(page, judge);

  // Pilot features are switched in code, so the settings do not offer them.
  await page.goto(`${BASE_PATH}/einstellungen`);
  await expect(page.getByRole("heading", { level: 2, name: "Rückmeldedatum" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pilotfunktionen" })).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", {
      name: "Datum und Uhrzeit mit der Auswahl Ihres Browsers eingeben",
    }),
  ).toHaveCount(0);

  // One native input each for the date and the times. 09:00 to 10:30 Berlin time in January is
  // 08:00 to 09:30 UTC.
  await page.goto(`${BASE_PATH}/overview/${id}/zeitfenster/neu`);
  await expect(page.getByRole("textbox", { name: "Tag" })).toHaveCount(0);
  await page.getByLabel("Datum", { exact: true }).fill("2099-01-07");
  await page.getByLabel("Beginn", { exact: true }).fill("09:00");
  await page.getByLabel("Ende", { exact: true }).fill("08:00");
  await page.getByRole("button", { name: "Speichern" }).click();

  // A rejected submit shows the message and keeps what was entered in the native inputs.
  await expect(page.getByText("Die Endzeit muss nach der Startzeit liegen.")).toBeVisible();
  await expect(page.getByLabel("Datum", { exact: true })).toHaveValue("2099-01-07");
  await expect(page.getByLabel("Ende", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Ende", { exact: true }).fill("10:30");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));
  expect(
    await db
      .selectFrom("time_slot")
      .select(["start_time", "end_time"])
      .where("appointment_id", "=", id)
      .execute(),
  ).toEqual([
    {
      start_time: new Date("2099-01-07T08:00:00Z"),
      end_time: new Date("2099-01-07T09:30:00Z"),
    },
  ]);
});

test("a choice stored earlier does not change the pilot features", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  await db
    .insertInto("pilot_feature")
    .values([
      { user_id: judge.id, feature: "native-date-time", enabled: false },
      { user_id: judge.id, feature: "min-duration", enabled: true },
    ])
    .execute();
  await signIn(page, judge);

  await page.goto(`${BASE_PATH}/overview/new`);
  await expect(page.getByRole("textbox", { name: "Aktenzeichen" })).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Mindestdauer der Verhandlung in Minuten" }),
  ).toHaveCount(0);
});
