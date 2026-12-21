import { getAuth } from "~/lib/auth/auth.server";
import { ANONYMOUS_ACTOR, logAudit } from "~/lib/infra/logging";
import { AUTH_BASE_PATH } from "~/lib/web/base-path";

const VERIFY_PATH = `${AUTH_BASE_PATH}/magic-link/verify`;

// Better Auth's error codes, such as INVALID_TOKEN. Anything else in the address is left out of
// the log: the error callback URL comes from the request.
const ERROR_CODE = /^[A-Za-z_]{1,64}$/;

export async function loader({ request }: { request: Request }) {
  const response = await getAuth().handler(request);
  if (new URL(request.url).pathname === VERIFY_PATH) auditVerification(response);
  return response;
}

export function action({ request }: { request: Request }) {
  return getAuth().handler(request);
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
