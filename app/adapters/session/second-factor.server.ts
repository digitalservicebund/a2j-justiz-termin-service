import { sql, type Kysely } from "kysely";

import { LOCK_MINUTES, MAX_FAILED_CODES } from "../../core/domain/second-factor.ts";
import type { Database } from "../../database/types.ts";
import { getAuth } from "../../lib/auth/auth.server.ts";
import { logAudit } from "../../lib/infra/logging.ts";

// The second factor of administrators (ADR 19): a TOTP code from an authenticator app, stored by
// Better Auth's two-factor plugin. The administration asks for it once per session. The plugin's
// HTTP endpoints are switched off (auth.server.ts), so only these functions reach it.

// The otpauth:// URI the authenticator app reads from the QR code. A factor that was started but
// not confirmed keeps its secret, so reloading the page shows the same code.
export async function enrolmentUri(db: Kysely<Database>, request: Request, userId: string) {
  const pending = await db
    .selectFrom("twoFactor")
    .select("verified")
    .where("userId", "=", userId)
    .executeTakeFirst();
  // A confirmed factor's secret is never shown again: only a reset leads back here.
  if (pending && pending.verified !== false) {
    throw new Error("second factor already confirmed");
  }
  const api = getAuth().api;
  const answer = pending
    ? await api.getTOTPURI({ headers: request.headers, body: {} })
    : await api.enableTwoFactor({ headers: request.headers, body: { method: "totp" } });
  if (!("totpURI" in answer)) throw new Error("two-factor plugin returned no TOTP URI");
  return answer.totpURI;
}

export type CodeResult =
  // The cookies to send: confirming the first code makes the plugin replace the session.
  { ok: true; setCookies: string[] } | { ok: false; reason: "invalid" | "locked" };

// Checks a code for the signed-in administrator and marks the session as verified. The plugin
// counts wrong codes only when it signs someone in, so the administration counts them here.
export async function verifyCode(
  db: Kysely<Database>,
  request: Request,
  userId: string,
  code: string,
): Promise<CodeResult> {
  const factor = await db
    .selectFrom("twoFactor")
    .select(["lockedUntil", "verified"])
    .where("userId", "=", userId)
    .executeTakeFirst();
  if (!factor) return { ok: false, reason: "invalid" };
  if (factor.lockedUntil && factor.lockedUntil.getTime() > Date.now()) {
    logAudit("auth.second-factor-failed", { actorId: userId, reason: "locked" });
    return { ok: false, reason: "locked" };
  }

  const result = await checkWithPlugin(request, code);
  if (!result) return failed(db, userId);

  await db
    .updateTable("twoFactor")
    .set({ failedVerificationCount: 0, lockedUntil: null })
    .where("userId", "=", userId)
    .execute();
  await db
    .updateTable("session")
    .set({ second_factor_verified_at: new Date() })
    .where("token", "=", result.token)
    .where("userId", "=", userId)
    .execute();
  logAudit(factor.verified ? "auth.second-factor-verified" : "auth.second-factor-enrolled", {
    actorId: userId,
  });
  return { ok: true, setCookies: result.setCookies };
}

// The plugin's answer: the token of the session, or null for a wrong code. The first code makes the
// plugin replace the session; it then sets the new token as a cookie but answers with the old one.
async function checkWithPlugin(request: Request, code: string) {
  try {
    const { headers, response } = await getAuth().api.verifyTOTP({
      headers: request.headers,
      body: { code },
      returnHeaders: true,
    });
    const setCookies = headers.getSetCookie();
    return { token: sessionTokenFrom(setCookies) ?? response.token, setCookies };
  } catch (error) {
    if (isInvalidCode(error)) return null;
    throw error;
  }
}

// The token in a session cookie that Better Auth sets: its value is "<token>.<signature>",
// URL-encoded.
export function sessionTokenFrom(setCookies: readonly string[]): string | undefined {
  for (const cookie of setCookies) {
    const match = /^[^=]*session_token=([^;]*)/.exec(cookie);
    if (!match?.[1]) continue;
    const value = decodeURIComponent(match[1]);
    const dot = value.lastIndexOf(".");
    if (dot > 0) return value.slice(0, dot);
  }
  return undefined;
}

function isInvalidCode(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("body" in error)) return false;
  const body = (error as { body?: { code?: unknown } }).body;
  return body?.code === "INVALID_CODE";
}

async function failed(db: Kysely<Database>, userId: string): Promise<CodeResult> {
  // One statement, so parallel attempts each count.
  const row = await db
    .updateTable("twoFactor")
    .set({
      failedVerificationCount: sql`coalesce("failedVerificationCount", 0) + 1`,
      lockedUntil: sql`case when coalesce("failedVerificationCount", 0) + 1 >= ${MAX_FAILED_CODES}
        then now() + make_interval(mins => ${LOCK_MINUTES}) end`,
    })
    .where("userId", "=", userId)
    .returning("lockedUntil")
    .executeTakeFirst();
  const locked = row?.lockedUntil != null;
  logAudit("auth.second-factor-failed", { actorId: userId, reason: locked ? "locked" : "invalid" });
  return { ok: false, reason: locked ? "locked" : "invalid" };
}
