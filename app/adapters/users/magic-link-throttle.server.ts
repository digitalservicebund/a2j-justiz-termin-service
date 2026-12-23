import { createHmac } from "node:crypto";

import { sql, type Kysely } from "kysely";

import type { Database } from "../../database/types.ts";

// At most MAX magic links per e-mail address within WINDOW_SECONDS (ADR 16). It caps the mail one
// inbox can be sent, and keeps short how long someone can lock a person out by requesting links
// for their address.
export const MAGIC_LINKS_PER_ADDRESS = { max: 5, windowSeconds: 15 * 60 };

// The counter only has to recognise an address again, so it keeps an HMAC of it: without the
// secret, the key cannot be traced back to the address.
export function addressKey(email: string, secret: string): string {
  return createHmac("sha256", secret).update(email.trim().toLowerCase()).digest("base64url");
}

// Counts a request for a magic link to the address and says whether it is within the limit. One
// statement, so replicas that count at the same time cannot both pass the last free slot. The
// window starts with the first request and uses the database's clock. Counters of windows that
// have ended are deleted.
export async function takeMagicLinkAllowance(
  db: Kysely<Database>,
  key: string,
  { max, windowSeconds } = MAGIC_LINKS_PER_ADDRESS,
): Promise<boolean> {
  const windowStart = sql<Date>`now() - make_interval(secs => ${windowSeconds})`;
  const ended = sql<boolean>`magic_link_throttle.window_start <= ${windowStart}`;
  const { count } = await db
    .insertInto("magic_link_throttle")
    .values({ key, count: 1, window_start: sql`now()` })
    .onConflict((oc) =>
      oc.column("key").doUpdateSet({
        count: sql`case when ${ended} then 1 else magic_link_throttle.count + 1 end`,
        window_start: sql`case when ${ended} then now() else magic_link_throttle.window_start end`,
      }),
    )
    .returning("count")
    .executeTakeFirstOrThrow();
  await db.deleteFrom("magic_link_throttle").where("window_start", "<=", windowStart).execute();
  return count <= max;
}
