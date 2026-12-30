import { data, redirect } from "react-router";

import { secondFactorState } from "~/adapters/session/second-factor-store.server";
import { verifyCode } from "~/adapters/session/second-factor.server";
import { requireAdminRole } from "~/adapters/session/session";
import { normalizeCode } from "~/core/domain/second-factor";
import { getDb } from "~/database/database";
import { ADMIN_PATH, SECOND_FACTOR_PATH, SECOND_FACTOR_SETUP_PATH } from "~/lib/web/paths";

import { CODE_FIELD, codeMessages } from "./second-factor-fields";

// What the pages of the second factor share (ADR 19): the setup page confirms a new factor with
// its first code, the code page asks for one once per session.

type Page = "setup" | "code";

// The administrator, if this page is the right one for them; otherwise a redirect to the one that
// is. A session that proved the factor goes on to the administration.
export async function requirePage(request: Request, page: Page) {
  const { user, sessionId } = await requireAdminRole(request);
  const { enrolled, verified } = await secondFactorState(getDb(), user.id, sessionId);
  if (verified) throw redirect(ADMIN_PATH);
  if (page === "setup" && enrolled) throw redirect(SECOND_FACTOR_PATH);
  if (page === "code" && !enrolled) throw redirect(SECOND_FACTOR_SETUP_PATH);
  return user;
}

type CodeActionResult = { error: string };

// Checks the code that the form sends. On success the administration opens, with the cookies of the
// session that the plugin replaces when it confirms a new factor.
export async function codeAction(request: Request, page: Page) {
  const user = await requirePage(request, page);
  const form = await request.formData();
  const code = normalizeCode(String(form.get(CODE_FIELD) ?? ""));
  if (code === null) {
    return data({ error: codeMessages.invalid } satisfies CodeActionResult, { status: 400 });
  }
  const result = await verifyCode(getDb(), request, user.id, code);
  if (!result.ok) {
    const error = result.reason === "locked" ? codeMessages.locked : codeMessages.wrong;
    return data({ error } satisfies CodeActionResult, {
      status: result.reason === "locked" ? 429 : 400,
    });
  }
  const headers = new Headers();
  for (const cookie of result.setCookies) headers.append("Set-Cookie", cookie);
  return redirect(ADMIN_PATH, { headers });
}
