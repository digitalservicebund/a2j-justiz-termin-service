import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";
import { sql, type Kysely } from "kysely";
import { z } from "zod";

import { insertAllowedDomain } from "../app/adapters/users/allowed-domains.server.ts";
import { insertUser } from "../app/adapters/users/users.server.ts";
import type { AuthUser, NewUserSchema } from "../app/core/domain/user.ts";
import { getDb } from "../app/database/database.ts";
import type { Database } from "../app/database/types.ts";
import { requireEnv } from "../app/lib/infra/env.ts";
import { SYSTEM_ACTOR } from "../app/lib/infra/logging.ts";
import { AUTH_BASE_PATH, BASE_PATH } from "../app/lib/web/base-path.ts";

export { BASE_PATH };
// Where the app is served, to compare with absolute URLs, e.g. `${baseURL}/overview`.
export const baseURL = `${requireEnv("BASE_URL")}${BASE_PATH}`;
// The start page, which the app reaches both with and without a trailing slash.
export const startPageURL = new RegExp(`^${baseURL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/?$`);
const mailpitURL = requireEnv("MAILPIT_URL");

type NewUser = z.infer<typeof NewUserSchema>;

// The court that judges and domains of the tests get: Amtsgericht Biberach an der Riß.
const DEFAULT_COURT = "B2402";

class Users {
  readonly emails = new Set<string>();
  readonly domains = new Set<string>();

  email(domain = "example.com") {
    const email = `e2e-${randomUUID()}@${domain}`;
    this.emails.add(email);
    return email;
  }

  // A unique domain on which addresses may sign up without being provisioned. They get its court.
  async allowedDomain(courtCode = DEFAULT_COURT) {
    const { domain } = await insertAllowedDomain(getDb(), SYSTEM_ACTOR, {
      domain: `e2e-${randomUUID()}.example.com`,
      courtCode,
    });
    this.domains.add(domain);
    return domain;
  }

  // A judge, unless the test passes other roles. A judge gets DEFAULT_COURT unless the test passes
  // another court, or null for a judge without one, as judges from before courts can be. The app
  // refuses to create those, so such a user is written to the database directly. An administrator
  // always gets Testgericht. A judge has finished the setup (Einrichtung) unless the test passes
  // `setupCompleted: false`, so that signing in leads to the overview.
  async create(
    input: Partial<NewUser> & { courtCode?: string | null; setupCompleted?: boolean } = {},
  ): Promise<AuthUser> {
    const { setupCompleted = true, ...userInput } = input;
    const email = userInput.email ?? this.email();
    this.emails.add(email);
    const roles = userInput.roles ?? ["richter"];
    const courtCode = userInput.courtCode === undefined ? DEFAULT_COURT : userInput.courtCode;
    const name = userInput.name ?? "E2E user";
    let id: string;
    if (courtCode === null && !roles.includes("admin")) {
      id = randomUUID();
      await getDb()
        .insertInto("user")
        .values({ id, email, name, roles, emailVerified: false })
        .execute();
    } else {
      ({ id } = await insertUser(getDb(), SYSTEM_ACTOR, { email, name, roles, courtCode }));
    }
    if (roles.includes("richter") && setupCompleted) {
      await getDb()
        .insertInto("richter")
        .values({ user_id: id, setup_completed_at: new Date() })
        .onConflict((oc) => oc.column("user_id").doUpdateSet({ setup_completed_at: new Date() }))
        .execute();
    }
    return { id, name, email, roles };
  }

  async createAdmin(): Promise<AuthUser> {
    const email = this.email();
    execFileSync(process.execPath, [
      "scripts/create-admin.ts",
      "--email",
      email,
      "--name",
      "E2E administrator",
    ]);
    return getDb()
      .selectFrom("user")
      .select(["id", "name", "email", "roles"])
      .where("email", "=", email)
      .executeTakeFirstOrThrow();
  }
}

const messageListSchema = z.object({
  messages: z.array(
    z.object({
      ID: z.string(),
      // The Message-ID header without its angle brackets.
      MessageID: z.string(),
      To: z.array(z.object({ Address: z.string() })),
      Subject: z.string(),
    }),
  ),
});

export async function messages(request: APIRequestContext, email: string) {
  const response = await request.get(`${mailpitURL}/api/v1/messages`, {
    headers: { Origin: mailpitURL },
  });
  expect(response.status()).toBe(200);
  return messageListSchema
    .parse(await response.json())
    .messages.filter((message) => message.To.some((recipient) => recipient.Address === email));
}

export async function readMagicLink(request: APIRequestContext, email: string): Promise<string> {
  await expect.poll(async () => (await messages(request, email)).length).toBeGreaterThan(0);
  const [message] = await messages(request, email);
  const response = await request.get(`${mailpitURL}/api/v1/message/${message!.ID}`, {
    headers: { Origin: mailpitURL },
  });
  expect(response.status()).toBe(200);
  const mail = z.object({ Text: z.string() }).parse(await response.json());
  const link = mail.Text.match(/https?:\/\/[^\s]+/)?.[0];
  expect(link, "email contains a magic-link verification URL").toBeTruthy();
  const url = new URL(link!);
  expect(url.origin).toBe(requireEnv("BASE_URL"));
  expect(url.pathname).toBe(`${AUTH_BASE_PATH}/magic-link/verify`);
  return url.href;
}

const attachmentSchema = z.object({ PartID: z.string(), FileName: z.string() });

// The newest mail to the address with this subject, with its text and attachments' contents.
export async function readMail(request: APIRequestContext, email: string, subject: string) {
  const find = async () =>
    (await messages(request, email)).find((message) => message.Subject === subject);
  await expect.poll(find).toBeDefined();
  const { ID, MessageID } = (await find())!;
  const response = await request.get(`${mailpitURL}/api/v1/message/${ID}`, {
    headers: { Origin: mailpitURL },
  });
  expect(response.status()).toBe(200);
  const mail = z
    .object({ Text: z.string(), Attachments: z.array(attachmentSchema) })
    .parse(await response.json());

  const attachments: Record<string, string> = {};
  for (const { PartID, FileName } of mail.Attachments) {
    const part = await request.get(`${mailpitURL}/api/v1/message/${ID}/part/${PartID}`, {
      headers: { Origin: mailpitURL },
    });
    expect(part.status()).toBe(200);
    attachments[FileName] = await part.text();
  }
  return { text: mail.Text, attachments, messageId: MessageID };
}

// The mails to the address with this subject.
export async function mailsWithSubject(request: APIRequestContext, email: string, subject: string) {
  return (await messages(request, email)).filter((message) => message.Subject === subject);
}

// Lets the judge get an e-mail for every answer, which is off by default, as the settings page does.
export async function notifyOnEachAnswer(db: Kysely<Database>, userId: string) {
  await db
    .insertInto("richter")
    .values({ user_id: userId, notify_on_each_answer: true })
    .onConflict((oc) => oc.column("user_id").doUpdateSet({ notify_on_each_answer: true }))
    .execute();
}

// Runs the daily job once, as the CronJob does: the built build/server/daily.js with the E2E
// settings Playwright loaded.
export function runDailyJob() {
  const result = spawnSync("node", ["build/server/daily.js"], {
    env: process.env,
    encoding: "utf8",
    timeout: 60_000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

const imapApiURL = requireEnv("IMAP_API_URL");

// The mails in the mailbox the daily job reads the bounces from (the fake IMAP), oldest first.
export async function mailboxMessages(request: APIRequestContext) {
  const response = await request.get(`${imapApiURL}/messages`);
  expect(response.status()).toBe(200);
  return z
    .object({ messages: z.array(z.object({ uid: z.number(), raw: z.string() })) })
    .parse(await response.json()).messages;
}

// Puts a raw mail into that mailbox, as a mail server does that sends a bounce back.
export async function deliverToMailbox(request: APIRequestContext, raw: string) {
  const response = await request.post(`${imapApiURL}/messages`, { data: raw });
  expect(response.status()).toBe(201);
}

const ervVersandURL = requireEnv("ERV_VERSAND_URL");

const ervMessageListSchema = z.object({
  messages: z.array(
    z.object({
      correlationId: z.string().nullable(),
      messageType: z.string().nullable(),
      receiver: z.string().nullable(),
      xjustizMessage: z.string().nullable(),
      attachments: z.array(z.object({ name: z.string(), content: z.string() })),
      reply: z.string().nullable(),
    }),
  ),
});

// What the app sent to the SAFE-ID through the fake ERV Versand, newest first.
export async function ervMessages(request: APIRequestContext, safeId: string) {
  const response = await request.get(`${ervVersandURL}/messages`, {
    params: { receiver: safeId },
  });
  expect(response.status()).toBe(200);
  return ervMessageListSchema.parse(await response.json()).messages;
}

// The newest ERV message to the SAFE-ID, with its XJustiz message and attachments' contents.
export async function readErvMessage(request: APIRequestContext, safeId: string) {
  await expect.poll(async () => (await ervMessages(request, safeId)).length).toBeGreaterThan(0);
  const [message] = await ervMessages(request, safeId);
  const attachments: Record<string, Buffer> = {};
  for (const { name, content } of message!.attachments) {
    attachments[name] = Buffer.from(content, "base64");
  }
  return { ...message!, attachments };
}

export async function issueMagicLink(request: APIRequestContext, email: string): Promise<string> {
  const response = await request.post(`${AUTH_BASE_PATH}/sign-in/magic-link`, {
    data: { email, callbackURL: `${BASE_PATH}/overview`, errorCallbackURL: `${BASE_PATH}/` },
  });
  expect(response.status()).toBe(200);
  return readMagicLink(request, email.toLowerCase());
}

// Clicks "Speichern" on the page of a time slot and waits for the draft. A slot on a public holiday
// or outside the judge's Sitzungstage is only saved by a second "Speichern" after the warning. For
// specs whose dates move with today and may hit a holiday; holidays.spec.ts checks the warning.
export async function saveSlot(page: Page) {
  const save = page.getByRole("button", { name: "Speichern" });
  await save.click();
  const warning = page
    .getByRole("alert")
    .filter({ hasText: "Bitte überprüfen Sie das Zeitfenster." });
  const draft = page.getByRole("heading", {
    level: 1,
    name: "Geben Sie die Verhandlungsdaten an",
  });
  await expect(warning.or(draft)).toBeVisible();
  if (await warning.isVisible()) {
    await save.click();
    await expect(draft).toBeVisible();
  }
}

// Signs the user in and lands on the overview, or with `landing` on another page, such as the setup
// (Einrichtung) of a judge who has not finished it.
export async function signIn(
  page: Page,
  user: AuthUser,
  options: { uppercase?: boolean; landing?: string } = {},
) {
  await page.goto(`${BASE_PATH}/`);
  await page
    .getByRole("textbox", { name: "E‑Mail-Adresse" })
    .fill(options.uppercase ? user.email.toUpperCase() : user.email);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Ihr Anmelde-Link wurde versendet");
  const link = await readMagicLink(page.request, user.email);
  await page.goto(link);
  await expect(page).toHaveURL(`${baseURL}${options.landing ?? "/overview"}`);
  await expect(page.getByText(user.email)).toBeVisible();
  return link;
}

// After a guest finished the survey comes the optional step to share Abwesenheiten. Goes on
// without sharing any.
export async function skipAbsences(page: Page) {
  await expect(page).toHaveURL(/\/abwesenheiten\?teilnehmer=/);
  await page.getByRole("link", { name: "Weiter" }).click();
}

export const test = base.extend<{ users: Users }, { db: Kysely<Database> }>({
  db: [
    // Playwright requires destructuring even for dependency-free fixtures.
    // oxlint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const db = getDb();
      await use(db);
      await db.destroy();
    },
    { scope: "worker" },
  ],
  users: [
    async ({ db, request }, use) => {
      const users = new Users();
      try {
        await use(users);
      } finally {
        const emails = [...users.emails];
        if (users.domains.size) {
          await db
            .deleteFrom("allowed_domain")
            .where("domain", "in", [...users.domains])
            .execute();
        }
        if (emails.length) {
          await db.deleteFrom("user").where("email", "in", emails).execute();
          await db
            .deleteFrom("verification")
            .where("identifier", "like", "magic-link:%")
            .where(sql<string>`lower("value"::jsonb ->> 'email')`, "in", emails)
            .execute();
          const ids: string[] = [];
          for (const email of emails)
            ids.push(...(await messages(request, email)).map((mail) => mail.ID));
          if (ids.length) {
            const response = await request.delete(`${mailpitURL}/api/v1/messages`, {
              headers: { Origin: mailpitURL },
              data: { IDs: ids },
            });
            expect(response.ok()).toBe(true);
          }
        }
      }
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";

// Picks a court in the court field without JavaScript: searches for it, then checks its result.
export async function pickCourt(
  page: Page,
  query = "Biberach an der",
  name = /Amtsgericht Biberach an der Riß/,
) {
  await page.getByRole("searchbox", { name: "Gericht" }).fill(query);
  await page.getByRole("button", { name: "Suchen" }).click();
  await page.getByRole("radio", { name }).check();
}
