import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

// Berlin is UTC+1 in January. Far in the future, so every event lies after today.
const at = (date: string, time: string) => new Date(`${date}T${time}:00+01:00`);

test("the calendar lists the judge's events from today on, by day, with cancelled slots marked", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });

  // An open Terminumfrage with two slots. A guest cannot attend the second one.
  const open = await db
    .insertInto("appointment")
    .values({
      user_id: judge.id,
      aktenzeichen: "574 C 1/99",
      court_code: "B2402",
      status: "open",
      min_duration_minutes: 30,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const [, ruledOut] = await db
    .insertInto("time_slot")
    .values([
      {
        appointment_id: open.id,
        start_time: at("2099-01-05", "09:00"),
        end_time: at("2099-01-05", "12:00"),
      },
      {
        appointment_id: open.id,
        start_time: at("2099-01-06", "09:00"),
        end_time: at("2099-01-06", "12:00"),
      },
    ])
    .returning("id")
    .execute();
  const guest = await db
    .insertInto("participant")
    .values({
      appointment_id: open.id,
      name: "Guest C",
      type: "individual",
      token: "calendar-guest",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("participant_response")
    .values({ participant_id: guest.id, slot_id: ruledOut!.id, status: "no" })
    .execute();

  // A confirmed hearing on the same day as the open slot. It needs its slot before it can be
  // confirmed.
  const confirmed = await db
    .insertInto("appointment")
    .values({
      user_id: judge.id,
      aktenzeichen: "574 C 2/99",
      status: "open",
      min_duration_minutes: 60,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const confirmedSlot = await db
    .insertInto("time_slot")
    .values({
      appointment_id: confirmed.id,
      start_time: at("2099-01-05", "13:00"),
      end_time: at("2099-01-05", "17:00"),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .updateTable("appointment")
    .set({
      status: "confirmed",
      confirmed_slot_id: confirmedSlot.id,
      confirmed_start_time: at("2099-01-05", "14:00"),
      confirmed_end_time: at("2099-01-05", "15:00"),
    })
    .where("id", "=", confirmed.id)
    .execute();

  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview`);
  await page
    .getByRole("navigation", { name: "Bereiche" })
    .getByRole("link", { name: "Kalender", exact: true })
    .click();

  await expect(page.getByRole("heading", { level: 1, name: "Kalender" })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText([
    "Montag, 5. Januar 2099",
    "Dienstag, 6. Januar 2099",
  ]);
  const entries = main.getByRole("list", { name: "Montag, 5. Januar 2099" }).getByRole("listitem");
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(0)).toContainText("09:00 bis 12:00");
  await expect(entries.nth(0)).toContainText("Vorläufig");
  await expect(entries.nth(0)).not.toContainText("Amtsgericht");
  await expect(entries.nth(1)).toContainText("14:00 bis 15:00");
  await expect(entries.nth(1)).toContainText("Bestätigt");

  // The slot the guest cannot attend stays, marked as cancelled.
  const cancelled = main
    .getByRole("list", { name: "Dienstag, 6. Januar 2099" })
    .getByRole("listitem");
  await expect(cancelled).toContainText("09:00 bis 12:00");
  await expect(cancelled).toContainText("Abgesagt");

  await entries.nth(1).getByRole("link", { name: "Verhandlung 574 C 2/99" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${confirmed.id}$`));
});

test("the calendar says when nothing is coming up", async ({ page, users }) => {
  await signIn(page, await users.create({ roles: ["richter"] }));
  await page.goto(`${BASE_PATH}/kalender`);

  await expect(
    page.getByText("Ab heute stehen keine Termine und keine vorläufigen Zeitfenster an."),
  ).toBeVisible();
});

test("with the calendar views switched on, the calendar still lists the days without JavaScript", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: judge.id,
      aktenzeichen: "574 C 3/99",
      court_code: "B2402",
      status: "open",
      min_duration_minutes: 30,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("time_slot")
    .values({
      appointment_id: id,
      start_time: at("2099-01-05", "09:00"),
      end_time: at("2099-01-05", "12:00"),
    })
    .execute();
  await signIn(page, judge);

  // The judge switches the pilot feature on in the settings.
  await page.goto(`${BASE_PATH}/einstellungen`);
  const views = page.getByRole("checkbox", {
    name: "Kalender als Liste, Woche oder Monat anzeigen",
  });
  await expect(views).not.toBeChecked();
  await views.check();
  await page
    .locator("form")
    .filter({ has: views })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(page.getByText("Ihre Pilotfunktionen wurden gespeichert.")).toBeVisible();
  await expect(views).toBeChecked();

  // FullCalendar needs JavaScript, so without it the page is the list of days, as before.
  await page.goto(`${BASE_PATH}/kalender`);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText(["Montag, 5. Januar 2099"]);
  const entry = main.getByRole("list", { name: "Montag, 5. Januar 2099" }).getByRole("listitem");
  await expect(entry).toContainText("09:00 bis 12:00");
  await expect(entry).toContainText("Vorläufig");
  await expect(main.getByRole("button", { name: "Woche" })).toHaveCount(0);

  await entry.getByRole("link", { name: "Verhandlung 574 C 3/99" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}$`));
});
