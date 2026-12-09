import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import ICAL from "ical.js";
import type { Kysely } from "kysely";

import type { Database } from "../app/database/types.ts";
import { BASE_PATH, expect, messages, readMail, signIn, test } from "./fixtures.ts";

// 15:30 to 18:00 Berlin time in November is 14:30 to 17:00 UTC; Monday 9 November 2099.
async function seedOpen(db: Kysely<Database>, userId: string, token = randomUUID()) {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen: "574 C 65412/26",
      court_code: "B2402",
      status: "open",
      universal_token: token,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const slots = await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2099-11-09T14:30:00Z", end_time: "2099-11-09T17:00:00Z" },
      { appointment_id: id, start_time: "2099-11-13T08:00:00Z", end_time: "2099-11-13T12:00:00Z" },
    ])
    .returning("id")
    .execute();
  return { id, slotIds: slots.map((slot) => slot.id) };
}

const events = (body: string) =>
  new ICAL.Component(ICAL.parse(body)).getAllSubcomponents("vevent").map((event) => ({
    status: event.getFirstPropertyValue("status"),
    start: new ICAL.Event(event).startDate.toJSDate().toISOString(),
  }));

// The file behind a download link, fetched with the page's cookies.
async function download(page: Page, name = "Termindatei herunterladen") {
  const link = page.getByRole("link", { name });
  await expect(link).toHaveAttribute("download");
  return page.request.get(new URL((await link.getAttribute("href"))!, page.url()).href);
}

test("a judge saves the proposed time windows and later the Termin in the calendar", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await seedOpen(db, judge.id);
  await signIn(page, judge);

  // Right after creating the Terminanfrage, in the step about keeping the windows free.
  await page.goto(`${BASE_PATH}/overview/${id}/created`);
  await expect(
    page.getByRole("heading", { name: "Terminblocker im Kalender speichern - Optional" }),
  ).toBeVisible();
  // The side navigation links the subscription page as well; this is the link in the step.
  const teaser = page.locator("section", {
    has: page.getByRole("heading", { name: "Terminblocker im Kalender speichern - Optional" }),
  });
  await expect(teaser.getByRole("link", { name: "Kalender abonnieren" })).toHaveAttribute(
    "href",
    `${BASE_PATH}/kalender-abonnieren`,
  );
  const open = await download(page);
  expect(open.status()).toBe(200);
  expect(open.headers()["content-disposition"]).toBe('attachment; filename="terminanfrage.ics"');
  expect(events(await open.text())).toEqual([
    { status: "TENTATIVE", start: "2099-11-09T14:30:00.000Z" },
    { status: "TENTATIVE", start: "2099-11-13T08:00:00.000Z" },
  ]);

  // On the detail page it is open, and the judge can fold it away.
  await page.goto(`${BASE_PATH}/overview/${id}`);
  const summary = page.getByRole("heading", { name: "Terminblocker im Kalender speichern" });
  await expect(page.getByRole("link", { name: "Termindatei herunterladen" })).toBeVisible();
  await summary.click();
  await expect(page.getByRole("link", { name: "Termindatei herunterladen" })).toBeHidden();

  // After choosing the Termin, the file holds only the Termin.
  await page.goto(`${BASE_PATH}/overview/${id}/select`);
  await page.getByRole("link", { name: /^Termin auswählen: .*9\. November 2099/ }).click();
  await page.getByLabel("Uhrzeit", { exact: true }).fill("16:00");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Termin bestätigen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/selected$`));
  await expect(
    page.getByRole("heading", { name: "Notieren Sie sich den Termin im Kalender." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Termin im Kalender speichern - Optional" }),
  ).toBeVisible();
  const confirmed = await download(page);
  expect(events(await confirmed.text())).toEqual([
    { status: "CONFIRMED", start: "2099-11-09T15:00:00.000Z" },
  ]);
});

test("a judge cannot download the calendar file of another judge's Terminanfrage", async ({
  page,
  users,
  db,
}) => {
  const owner = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  const { id } = await seedOpen(db, owner.id);

  await signIn(page, other);
  const response = await page.request.get(`${BASE_PATH}/overview/${id}/terminanfrage.ics`);
  expect(response.status()).toBe(404);
});

test("a guest saves the windows they gave, without any link to the judge", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const token = randomUUID();
  const { id, slotIds } = await seedOpen(db, judge.id, token);
  // The guest is available from 16:00 to 17:00 on 9 November, and not on 13 November.
  const { id: participantId } = await db
    .insertInto("participant")
    .values({ appointment_id: id, name: "Guest C", type: "universal" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const [yes] = await db
    .insertInto("participant_response")
    .values([
      { participant_id: participantId, slot_id: slotIds[0]!, status: "yes" },
      { participant_id: participantId, slot_id: slotIds[1]!, status: "no" },
    ])
    .returning("id")
    .execute();
  await db
    .insertInto("participant_response_window")
    .values({
      response_id: yes!.id,
      start_time: "2099-11-09T15:00:00Z",
      end_time: "2099-11-09T16:00:00Z",
    })
    .execute();

  await page.goto(`${BASE_PATH}/anfrage/${token}/naechste-schritte?teilnehmer=${participantId}`);
  await expect(
    page.getByRole("heading", { name: "Terminblocker im Kalender speichern - Optional" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Kalender abonnieren" })).toHaveCount(0);

  const response = await download(page);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-disposition"]).toBe(
    'attachment; filename="terminblocker.ics"',
  );
  const body = await response.text();
  expect(events(body)).toEqual([{ status: "TENTATIVE", start: "2099-11-09T15:00:00.000Z" }]);
  expect(body).not.toContain("http");

  // Someone else's participant id, or none, does not open the file.
  for (const search of ["?teilnehmer=00000000-0000-0000-0000-000000000000", ""]) {
    const denied = await page.request.get(
      `${BASE_PATH}/anfrage/${token}/terminblocker.ics${search}`,
    );
    expect(denied.status()).toBe(404);
  }
  const wrongToken = await page.request.get(
    `${BASE_PATH}/anfrage/${randomUUID()}/terminblocker.ics?teilnehmer=${participantId}`,
  );
  expect(wrongToken.status()).toBe(404);
});

test("choosing the Termin mails it to the guests invited by e-mail, and only to them", async ({
  page,
  users,
  db,
  request,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await seedOpen(db, judge.id);
  const suffix = randomUUID().slice(0, 8);
  const mailed = `person.a.${suffix}@example.com`;
  const manual = `person.b.${suffix}@example.com`;
  const ervOnly = `person.c.${suffix}@example.com`;
  const participants = await db
    .insertInto("participant")
    .values([
      {
        appointment_id: id,
        name: "Person A",
        email: mailed,
        type: "individual",
        token: randomUUID(),
      },
      {
        appointment_id: id,
        name: "Person B",
        email: manual,
        type: "individual",
        token: randomUUID(),
      },
      {
        appointment_id: id,
        name: "Person C",
        email: ervOnly,
        safe_id: "DE.Example.00000000-0000-4000-8000-000000000001.0001",
        type: "individual",
        token: randomUUID(),
      },
    ])
    .returning("id")
    .execute();
  await db
    .insertInto("participant_invitation")
    .values([
      { participant_id: participants[0]!.id, channel: "email", status: "sent" },
      { participant_id: participants[1]!.id, channel: "manual", status: "sent" },
      {
        participant_id: participants[2]!.id,
        channel: "erv",
        status: "sent",
        correlation_id: randomUUID(),
      },
    ])
    .execute();

  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/${id}/select`);
  await page.getByRole("link", { name: /^Termin auswählen: .*9\. November 2099/ }).click();
  await page.getByLabel("Uhrzeit", { exact: true }).fill("16:00");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Termin bestätigen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/selected$`));

  const mail = await readMail(
    request,
    mailed,
    "Amtsgericht Biberach an der Riß hat einen Termin ausgewählt. 574 C 65412/26.",
  );
  expect(mail.text).toContain("Halten Sie sich den Termin unverbindlich bis zur Ladung frei.");
  expect(mail.text).toContain("Gericht: Amtsgericht Biberach an der Riß");
  expect(mail.text).toContain("Aktenzeichen: 574 C 65412/26");
  expect(mail.text).toMatch(/Termin: \p{L}+, 9\. November 2099 um 16:00/u);
  expect(mail.text).not.toContain(BASE_PATH);
  const calendar = mail.attachments["termin.ics"];
  expect(calendar).toBeDefined();
  expect(events(calendar!)).toEqual([{ status: "CONFIRMED", start: "2099-11-09T15:00:00.000Z" }]);
  expect(calendar).not.toContain("http");

  // The others were not invited by e-mail and get nothing.
  for (const address of [manual, ervOnly]) {
    expect(await messages(request, address)).toEqual([]);
  }
});
