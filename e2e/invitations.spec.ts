import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import type { Page } from "@playwright/test";
import type { Kysely } from "kysely";

import type { AppointmentStatus, Database } from "../app/database/types.ts";
import { xjustizErrors } from "../tests/xjustiz.ts";
import {
  BASE_PATH,
  baseURL,
  deliverToMailbox,
  ervMessages,
  expect,
  mailboxMessages,
  mailsWithSubject,
  readErvMessage,
  readMail,
  runDailyJob,
  signIn,
  test,
} from "./fixtures.ts";

// Obviously fake SAFE-IDs. The local fake ERV Versand (tests/mock-services/fake-erv-versand.ts)
// answers "sent" for a new one per test, so each test finds its own messages there, and "Receiver
// Unknown" for the one with the all-zero UUID.
const newSafeId = () => `DE.Example.${randomUUID()}.0001`;
const UNKNOWN_SAFE_ID = "DE.Example.00000000-0000-0000-0000-000000000000.0000";
// Not a SAFE-ID at all: the app does not hand it to the ERV.
const MALFORMED_SAFE_ID = "DE.Example.1";

// Matches the SAFE-ID exactly: "DE.Example.1" is a prefix of a random SAFE-ID that starts with "1".
const safeIdRow = (page: Page, safeId: string) =>
  page.getByRole("row").filter({ has: page.getByText(safeId, { exact: true }) });

// The page of a guest, with all their invitations, reached from the arrow in their row.
async function openGuest(page: Page, appointmentId: string, who: string) {
  await page.goto(`${BASE_PATH}/overview/${appointmentId}`);
  await page.getByRole("link", { name: `Angaben von ${who} ansehen` }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(who);
}

// An ERV invitation is settled when the ERV's reply arrives, after the page showed it as pending.
// Without JavaScript the page does not update by itself, so reload until `where` shows `text`.
async function expectEventually(
  page: Page,
  where: () => ReturnType<Page["getByRole"]>,
  text: string,
) {
  await expect
    .poll(async () => {
      await page.reload();
      return where().textContent();
    })
    .toContain(text);
}

const invitationSection = (page: Page) => page.getByRole("region", { name: "Einladung" });

// The ERV invitation the guest got: a valid XJustiz message with the PDF that holds their link.
async function expectErvInvitation(page: Page, safeId: string, token: string) {
  const message = await readErvMessage(page.request, safeId);
  expect(message.messageType).toBe("de.justiz.basisdienst.erv.send-egvp-message.v1");
  expect(message.reply).toBe("de.justiz.basisdienst.erv.egvp-message-sent.v1");

  const xml = message.xjustizMessage!;
  expect(await xjustizErrors(xml)).toEqual([]);
  // Sent by the judge's court, Amtsgericht Biberach an der Riß.
  expect(xml).toContain('<tns:gericht listVersionID="3.8"><code>B2402</code></tns:gericht>');
  expect(xml).toContain(`<tns:sonstige>${safeId}</tns:sonstige>`);
  expect(xml).toContain(
    "<tns:kurzrubrum>Terminanfrage zum Aktenzeichen 574 C 7/26</tns:kurzrubrum>",
  );
  expect(xml).toContain("<tns:dateiname>Nachrichtentext.pdf</tns:dateiname>");

  expect(Object.keys(message.attachments)).toEqual(["Nachrichtentext.pdf"]);
  const pdf = message.attachments["Nachrichtentext.pdf"]!;
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  // The link annotation carries the guest's personal survey URL.
  expect(pdf.toString("latin1")).toContain(`/URI (${baseURL}/anfrage/${token})`);
}

// A Terminanfrage with two slots and four guests: one reachable by e-mail, one by a SAFE-ID that
// the ERV accepts, one by a malformed SAFE-ID that nothing can deliver to, and one with a name only.
// A draft is ready to be created; any other status is seeded as it is, without invitations.
// Closes the Terminanfrage: the judge chose its first slot.
async function confirmFirstSlot(db: Kysely<Database>, appointmentId: string) {
  const slot = await db
    .selectFrom("time_slot")
    .select(["id", "start_time", "end_time"])
    .where("appointment_id", "=", appointmentId)
    .orderBy("start_time")
    .executeTakeFirstOrThrow();
  await db
    .updateTable("appointment")
    .set({
      status: "confirmed",
      confirmed_slot_id: slot.id,
      confirmed_start_time: slot.start_time,
      confirmed_end_time: slot.end_time,
    })
    .where("id", "=", appointmentId)
    .execute();
}

async function seed(
  db: Kysely<Database>,
  userId: string,
  guestEmail: string,
  status: AppointmentStatus = "open",
  safeId: string = newSafeId(),
) {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen: "574 C 7/26",
      status,
      court_code: "B2402",
      response_deadline: "2099-09-01",
      // A draft gets its survey token when it is published.
      universal_token: status === "draft" ? null : `token-${randomUUID()}`,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  // 09:00 bis 10:30 Berlin time in summer.
  await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2099-09-17T07:00:00Z", end_time: "2099-09-17T08:30:00Z" },
      { appointment_id: id, start_time: "2099-09-18T07:00:00Z", end_time: "2099-09-18T08:30:00Z" },
    ])
    .execute();
  const token = `token-${randomUUID()}`;
  const safeIdToken = `token-${randomUUID()}`;
  // Added one after another, so they are listed in this order.
  const guests = [
    { name: "Person A", email: guestEmail, token },
    { safe_id: safeId, token: safeIdToken },
    { safe_id: MALFORMED_SAFE_ID, token: `token-${randomUUID()}` },
    { name: "Person C", token: `token-${randomUUID()}` },
  ];
  for (const [index, guest] of guests.entries()) {
    await db
      .insertInto("participant")
      .values({
        appointment_id: id,
        type: "individual",
        created_at: new Date(Date.UTC(2026, 0, 1, 9, index)),
        ...guest,
      })
      .execute();
  }
  return { id, token, safeId, safeIdToken };
}

// Publishes the seeded draft the way the judge does, from its review.
async function create(page: Page, id: string) {
  await page.goto(`${BASE_PATH}/overview/${id}/confirm`);
  await page.getByRole("button", { name: "Terminanfrage erstellen" }).click();
  await expect(page).toHaveURL(`${baseURL}/overview/${id}/created`);
}

const recordedOf = (db: Kysely<Database>, id: string) =>
  db
    .selectFrom("participant_invitation")
    .innerJoin("participant", "participant.id", "participant_invitation.participant_id")
    .select(["participant.safe_id as safeId", "channel", "status", "failure"])
    .where("participant.appointment_id", "=", id)
    .orderBy("participant_invitation.created_at")
    .execute();

test("creating the Terminanfrage invites every guest by e-mail or ERV and names those it could not reach", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const guestEmail = users.email();
  const { id, token, safeId, safeIdToken } = await seed(db, judge.id, guestEmail, "draft");

  await signIn(page, judge);
  await create(page, id);

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Sie haben die Terminanfrage erstellt und eine verfahrensbeteiligte Person wurde per E-Mail und eine über das ERV eingeladen.",
    }),
  ).toBeVisible();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText(
    `Die Einladung an ${MALFORMED_SAFE_ID} konnte nicht gesendet werden.`,
  );
  // The page has nothing left to invite with.
  await expect(page.getByRole("button", { name: /einladen|eingeladen markieren/i })).toHaveCount(0);

  // E-mail: the guest gets the personal survey link.
  const mail = await readMail(page.request, guestEmail, "Einladung zur Terminanfrage");
  expect(mail.text).toContain(`${baseURL}/anfrage/${token}`);
  expect(mail.text).toContain("574 C 7/26");
  // ERV: the guest with a SAFE-ID gets the PDF with their link.
  await expectErvInvitation(page, safeId, safeIdToken);
  // Nothing could deliver to the malformed SAFE-ID, so it was never handed over.
  expect(await ervMessages(page.request, MALFORMED_SAFE_ID)).toEqual([]);

  // The detail page names the guests whose invitation needs the judge.
  await alert.getByRole("link", { name: "Zur Terminanfrage" }).click();
  await expect(page).toHaveURL(`${baseURL}/overview/${id}#verfahrensbeteiligte`);
  await expect(safeIdRow(page, MALFORMED_SAFE_ID)).toContainText("Einladung nicht gesendet");
  await expect(page.getByRole("row").filter({ hasText: "Person C" })).toContainText(
    "Nicht eingeladen",
  );
  await expect(page.getByRole("row").filter({ hasText: "Person A" })).not.toContainText(
    "Einladung",
  );
  await expect(page.getByRole("button", { name: "Als eingeladen markieren" })).toHaveCount(0);

  // The page of each guest lists how they were invited.
  await openGuest(page, id, "Person A");
  await expect(invitationSection(page)).toContainText("Per E-Mail eingeladen");
  await openGuest(page, id, safeId);
  await expectEventually(page, () => invitationSection(page), "Per ERV eingeladen");
  await openGuest(page, id, MALFORMED_SAFE_ID);
  await expect(invitationSection(page)).toContainText("Per ERV: nicht zugestellt");
  await page.goto(`${BASE_PATH}/overview/${id}`);

  const recorded = await recordedOf(db, id);
  expect(recorded).toHaveLength(3);
  expect(recorded).toEqual(
    expect.arrayContaining([
      { safeId: null, channel: "email", status: "sent", failure: null },
      { safeId, channel: "erv", status: "sent", failure: null },
      { safeId: MALFORMED_SAFE_ID, channel: "erv", status: "failed", failure: "not handed over" },
    ]),
  );

  // Sending it again cannot reach the malformed SAFE-ID either, and says so.
  await page
    .getByRole("button", { name: `Erneut senden über das ERV an ${MALFORMED_SAFE_ID}` })
    .click();
  await expect(
    page.getByText(`Die Einladung an ${MALFORMED_SAFE_ID} konnte nicht gesendet werden.`),
  ).toBeVisible();
  expect(await recordedOf(db, id)).toHaveLength(4);
});

test("an ERV invitation the ERV does not deliver shows as not delivered and can be sent again", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await seed(db, judge.id, users.email(), "draft", UNKNOWN_SAFE_ID);

  await signIn(page, judge);
  await create(page, id);

  await page.goto(`${BASE_PATH}/overview/${id}`);
  await expectEventually(page, () => safeIdRow(page, UNKNOWN_SAFE_ID), "Einladung nicht gesendet");

  // The ERV got the invitation and refused it.
  const [message] = await ervMessages(page.request, UNKNOWN_SAFE_ID);
  expect(message!.reply).toBe("de.justiz.basisdienst.erv.send-egvp-message-failed.v1");
  const refused = (await recordedOf(db, id)).filter((row) => row.safeId === UNKNOWN_SAFE_ID);
  expect(refused).toEqual([
    {
      safeId: UNKNOWN_SAFE_ID,
      channel: "erv",
      status: "failed",
      failure: "https://schemas.service.justiz.de/basisdienst/erv/problems/receiver-unknown",
    },
  ]);

  // Sent again: handed over once more, and the new invitation is listed on top of the old one.
  const before = (await ervMessages(page.request, UNKNOWN_SAFE_ID)).length;
  await page
    .getByRole("button", { name: `Erneut senden über das ERV an ${UNKNOWN_SAFE_ID}` })
    .click();
  await expect(page).toHaveURL(`${baseURL}/overview/${id}#verfahrensbeteiligte`);
  await expect
    .poll(async () => (await ervMessages(page.request, UNKNOWN_SAFE_ID)).length)
    .toBe(before + 1);
  await openGuest(page, id, UNKNOWN_SAFE_ID);
  await expect
    .poll(async () => {
      await page.reload();
      return invitationSection(page).getByText("Per ERV: nicht zugestellt").count();
    })
    .toBe(2);
});

// What the guest's mail server sends back when it cannot deliver a mail after it accepted it: a
// delivery status notification (RFC 3464) that quotes the headers of the mail.
function bounceOf(email: string, messageId: string, status: string) {
  return [
    "From: Mail Delivery System <mailer-daemon@example.com>",
    "To: jts@example.com",
    "Subject: Undelivered Mail Returned to Sender",
    'Content-Type: multipart/report; report-type=delivery-status; boundary="B"',
    "",
    "--B",
    "Content-Type: text/plain",
    "",
    "Your message could not be delivered.",
    "--B",
    "Content-Type: message/delivery-status",
    "",
    "Reporting-MTA: dns; mx.example.com",
    "",
    `Final-Recipient: rfc822; ${email}`,
    `Action: ${status.startsWith("5.") ? "failed" : "delayed"}`,
    `Status: ${status}`,
    "",
    "--B",
    "Content-Type: text/rfc822-headers",
    "",
    `To: ${email}`,
    `Message-ID: <${messageId}>`,
    "Subject: Einladung zur Terminanfrage",
    "--B--",
    "",
  ].join("\r\n");
}

const NOTICE_SUBJECT = "Eine Nachricht an Verfahrensbeteiligte wurde nicht zugestellt. 574 C 7/26.";

test("an e-mail invitation that bounces shows as not sent after the daily job, which deletes the bounce and tells the judge", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const guestEmail = users.email();
  const { id } = await seed(db, judge.id, guestEmail, "draft");
  await signIn(page, judge);
  await create(page, id);

  // The invitation is recorded with the id of its Message-ID, which the bounce quotes.
  const { messageId } = await readMail(page.request, guestEmail, "Einladung zur Terminanfrage");
  const invitation = await db
    .selectFrom("participant_invitation")
    .innerJoin("participant", "participant.id", "participant_invitation.participant_id")
    .select(["participant_invitation.id", "correlation_id"])
    .where("participant.email", "=", guestEmail)
    .executeTakeFirstOrThrow();
  expect(messageId).toMatch(new RegExp(`^${invitation.correlation_id}@`));

  const delayed = bounceOf(guestEmail, messageId, "4.4.1");
  await deliverToMailbox(page.request, delayed);
  await deliverToMailbox(page.request, bounceOf(guestEmail, messageId, "5.1.1"));

  const run = runDailyJob();
  expect(run.status, run.output).toBe(0);
  // The log names no address.
  expect(run.output).not.toContain(guestEmail);

  const bounced = await db
    .selectFrom("participant_invitation")
    .select(["status", "failure"])
    .where("id", "=", invitation.id)
    .executeTakeFirstOrThrow();
  expect(bounced).toEqual({ status: "failed", failure: "bounced" });
  await openGuest(page, id, "Person A");
  await expect(invitationSection(page)).toContainText("Per E-Mail: nicht gesendet");

  // The judge is told once, about the bounce only: the page showed the malformed SAFE-ID as not
  // sent when the judge created the Terminanfrage.
  const notice = await readMail(page.request, judge.email, NOTICE_SUBJECT);
  expect(notice.text).toContain("- Person A: Einladung per E-Mail");
  expect(notice.text).not.toContain(MALFORMED_SAFE_ID);
  expect(notice.text).toContain(`${BASE_PATH}/overview/${id}`);
  const again = runDailyJob();
  expect(again.status, again.output).toBe(0);
  expect(await mailsWithSubject(page.request, judge.email, NOTICE_SUBJECT)).toHaveLength(1);

  // The permanent bounce is gone; a delay report is not a bounce and stays.
  const left = (await mailboxMessages(page.request)).map(({ raw }) => raw);
  expect(left).toContain(delayed);
  expect(left.filter((raw) => raw.includes(messageId))).toEqual([delayed]);
});

test("a closed Terminanfrage shows the guests but cannot send invitations again", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await seed(db, judge.id, users.email());
  await confirmFirstSlot(db, id);
  const [guest] = await db
    .selectFrom("participant")
    .select("id")
    .where("appointment_id", "=", id)
    .execute();

  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/${id}`);

  await expect(page.getByRole("table", { name: "Verfahrensbeteiligte" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Erneut senden/ })).toHaveCount(0);

  // A forged request is refused and records nothing.
  const response = await page.request.post(`${BASE_PATH}/overview/${id}`, {
    form: { intent: `resend-email:${guest!.id}` },
    headers: { Origin: new URL(baseURL).origin },
  });
  expect(response.status()).toBe(404);
  expect(await recordedOf(db, id)).toHaveLength(0);
});

test("another judge cannot send the invitations", async ({ page, users, db }) => {
  const owner = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  const { id } = await seed(db, owner.id, users.email());
  const [guest] = await db
    .selectFrom("participant")
    .select("id")
    .where("appointment_id", "=", id)
    .execute();

  await signIn(page, other);
  const response = await page.request.post(`${BASE_PATH}/overview/${id}`, {
    form: { intent: `resend-email:${guest!.id}` },
    headers: { Origin: new URL(baseURL).origin },
  });
  expect(response.status()).toBe(404);
  expect(await recordedOf(db, id)).toHaveLength(0);
});

const safeIdGuest = async (db: Kysely<Database>, appointmentId: string) =>
  db
    .selectFrom("participant")
    .select(["id", "token"])
    .where("appointment_id", "=", appointmentId)
    .where("safe_id", "is not", null)
    .where("safe_id", "!=", MALFORMED_SAFE_ID)
    .executeTakeFirstOrThrow();

test("the judge downloads the invitation of a guest with a SAFE-ID as a PDF for the ERV", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, safeId } = await seed(db, judge.id, users.email());
  const guest = await safeIdGuest(db, id);

  await signIn(page, judge);

  // Only the guests with a SAFE-ID get the PDF, on their page.
  await openGuest(page, id, "Person A");
  await expect(page.getByRole("link", { name: "PDF für ERV" })).toHaveCount(0);
  await openGuest(page, id, safeId);
  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "PDF für ERV" }).click();
  const download = await downloading;

  expect(download.suggestedFilename()).toBe("Einladung-Terminanfrage-574-C-7-26.pdf");
  const pdf = await readFile((await download.path())!);
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  // The link annotation carries the guest's personal survey URL.
  expect(pdf.toString("latin1")).toContain(`/URI (${baseURL}/anfrage/${guest.token})`);

  // Downloading is not an invitation.
  await expect(invitationSection(page)).toContainText("Nicht eingeladen");
  const recorded = await db
    .selectFrom("participant_invitation")
    .select("id")
    .where("participant_id", "=", guest.id)
    .execute();
  expect(recorded).toHaveLength(0);
});

const ervPdfPath = async (db: Kysely<Database>, appointmentId: string) =>
  `${BASE_PATH}/overview/${appointmentId}/verfahrensbeteiligte/${(await safeIdGuest(db, appointmentId)).id}/erv.pdf`;

test("the ERV PDF is not served for a closed Terminanfrage", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await seed(db, judge.id, users.email());
  await confirmFirstSlot(db, id);

  await signIn(page, judge);
  const response = await page.request.get(await ervPdfPath(db, id));
  expect(response.status()).toBe(404);
});

test("another judge cannot download the ERV PDF", async ({ page, users, db }) => {
  const owner = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  const { id } = await seed(db, owner.id, users.email());

  await signIn(page, other);
  const response = await page.request.get(await ervPdfPath(db, id));
  expect(response.status()).toBe(404);
});
