import { redirect } from "react-router";

import {
  getAuth,
  MAGIC_LINK_REQUEST_PATH,
  MAGIC_LINK_VERIFY_PATH,
  RATE_LIMITED_ERROR,
} from "~/lib/auth/auth.server";
import { ANONYMOUS_ACTOR, logAudit } from "~/lib/infra/logging";
import { AUTH_BASE_PATH } from "~/lib/web/base-path";

const VERIFY_PATH = `${AUTH_BASE_PATH}${MAGIC_LINK_VERIFY_PATH}`;
const REQUEST_PATH = `${AUTH_BASE_PATH}${MAGIC_LINK_REQUEST_PATH}`;

// Better Auth's error codes, such as INVALID_TOKEN. Anything else in the address is left out of
// the log: the error callback URL comes from the request.
const ERROR_CODE = /^[A-Za-z_]{1,64}$/;

export async function loader({ request }: { request: Request }) {
  const response = await getAuth().handler(request);
  if (new URL(request.url).pathname !== VERIFY_PATH) return response;
  // Too many clicks from one IP address (ADR 16): the start page says so, instead of Better Auth's
  // JSON answer.
  if (response.status === 429) {
    logAudit("auth.magic-link-throttled", { actorId: ANONYMOUS_ACTOR, limit: "ip" });
    // React Router puts the base path in front.
    return redirect(`/?error=${RATE_LIMITED_ERROR}`);
  }
  auditVerification(response);
  return response;
}

export async function action({ request }: { request: Request }) {
  const response = await getAuth().handler(request);
  if (response.status === 429 && new URL(request.url).pathname === REQUEST_PATH) {
    logAudit("auth.magic-link-throttled", { actorId: ANONYMOUS_ACTOR, limit: "ip" });
  }
  return response;
}

// A successful sign-in is recorded when its session is created (auth.server.ts). A magic link that
// creates no session, because it expired or was used before, is recorded here. The person is not
// known then, so the actor is anonymous.
function auditVerification(response: Response) {
  const signedIn = response.headers
    .getSetCookie()
    .some((cookie) => /session_token=[^;]+/.test(cookie));
  if (signedIn) return;
  const location = response.headers.get("Location");
  const error = location ? new URL(location, "http://localhost").searchParams.get("error") : null;
  logAudit("auth.sign-in-failed", {
    actorId: ANONYMOUS_ACTOR,
    reason: error && ERROR_CODE.test(error) ? error : "unknown",
  });
}
