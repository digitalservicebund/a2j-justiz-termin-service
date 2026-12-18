import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import type { Kysely } from "kysely";
import { extractText, getDocumentProxy } from "unpdf";

import type { AppointmentStatus, Database } from "../app/database/types.ts";
import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

// A published Terminanfrage with a guest who was invited by e-mail and answered, and one who
// answered through the general link.
async function seed(db: Kysely<Database>, userId: string, status: AppointmentStatus = "open") {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen: "574 C 7/26",
      status,
      court_code: "B2402",
      response_deadline: "2099-09-01",
      universal_token: status === "draft" ? null : `token-${randomUUID()}`,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  // 09:00 to 10:30 Berlin time in summer.
  const slot = await db
    .insertInto("time_slot")
    .values({
      appointment_id: id,
      start_time: "2099-09-17T07:00:00Z",
      end_time: "2099-09-17T08:30:00Z",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const guest = await db
    .insertInto("participant")
    .values({
      appointment_id: id,
      name: "Person A",
      email: "person.a@example.com",
      type: "individual",
      token: `token-${randomUUID()}`,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("participant_invitation")
    .values({ participant_id: guest.id, channel: "email", status: "sent" })
    .execute();
  await db
    .insertInto("participant_response")
    .values({ participant_id: guest.id, slot_id: slot.id, status: "no" })
    .execute();
  const generalGuest = await db
    .insertInto("participant")
    .values({ appointment_id: id, name: "Guest B", type: "universal" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const yes = await db
    .insertInto("participant_response")
    .values({ participant_id: generalGuest.id, slot_id: slot.id, status: "yes" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("participant_response_window")
    .values({
      response_id: yes.id,
      start_time: "2099-09-17T07:00:00Z",
      end_time: "2099-09-17T08:30:00Z",
    })
    .execute();
  return id;
}

const summaryPath = (id: string) => `${BASE_PATH}/overview/${id}/zusammenfassung.pdf`;

test("the judge downloads the Zusammenfassung of a Terminanfrage as a PDF", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const id = await seed(db, judge.id);

  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/${id}`);
  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Zusammenfassung als PDF herunterladen" }).click();
  const download = await downloading;

  expect(download.suggestedFilename()).toMatch(
    /^Terminanfrage-574-C-7-26-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}\.pdf$/,
  );
  const pdf = await readFile((await download.path())!);
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf)), {
    mergePages: true,
  });
  const flat = text.replaceAll(/\s+/g, " ");
  expect(flat).toContain("Aktenzeichen: 574 C 7/26");
  // Everyone the judge listed answered; guests of the general link are not waited for.
  expect(flat).toContain("Status: Alle haben ihre Verfügbarkeiten angegeben");
  expect(flat).toContain("Person A: Nein");
  expect(flat).toContain("Guest B: Ja");
  expect(flat).toContain("Einladung per E-Mail am");
  expect(flat).toContain("Hat über den allgemeinen Link geantwortet");
  // No survey link: nobody can answer for a guest with the PDF.
  expect(pdf.toString("latin1")).not.toContain("/URI");
});

test("a draft has no Zusammenfassung", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const id = await seed(db, judge.id, "draft");

  await signIn(page, judge);
  const response = await page.request.get(summaryPath(id));
  expect(response.status()).toBe(404);
});

test("another judge cannot download the Zusammenfassung", async ({ page, users, db }) => {
  const owner = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  const id = await seed(db, owner.id);

  await signIn(page, other);
  const response = await page.request.get(summaryPath(id));
  expect(response.status()).toBe(404);
});
