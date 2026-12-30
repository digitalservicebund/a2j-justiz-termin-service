import { redirect } from "react-router";

import { AuthUserSchema, hasRole, type AuthUser, type UserRole } from "../../core/domain/user.ts";
import { getDb } from "../../database/database.ts";
import { getAuth } from "../../lib/auth/auth.server.ts";
import { logAudit } from "../../lib/infra/logging.ts";
import { SECOND_FACTOR_PATH, SECOND_FACTOR_SETUP_PATH } from "../../lib/web/paths.ts";
import { secondFactorState } from "./second-factor-store.server.ts";

// The signed-in user with the id of their session, or null.
async function getSignedIn(request: Request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return null;
  const user = await getDb()
    .selectFrom("user")
    .select(["id", "name", "email", "roles"])
    .where("id", "=", session.user.id)
    .executeTakeFirst();
  return user ? { user: AuthUserSchema.parse(user), sessionId: session.session.id } : null;
}

export async function getSessionUser(request: Request): Promise<AuthUser | null> {
  return (await getSignedIn(request))?.user ?? null;
}

export async function requireUser(request: Request): Promise<AuthUser> {
  const user = await getSessionUser(request);
  if (!user) throw redirect("/");
  return user;
}

export async function requireRole(request: Request, role: UserRole): Promise<AuthUser> {
  const user = await requireUser(request);
  if (!hasRole(user, role)) throw forbidden(user, role);
  return user;
}

// An administrator, whether or not this session proved the second factor yet. Only the pages that
// ask for the factor or set it up use this; every other page of the administration uses
// requireAdmin.
export async function requireAdminRole(request: Request) {
  const signedIn = await getSignedIn(request);
  if (!signedIn) throw redirect("/");
  if (!signedIn.user.roles.includes("admin")) throw forbidden(signedIn.user, "admin");
  return signedIn;
}

// An administrator whose session proved the second factor (ADR 19). Without it, the page asks for
// a code, or sets up the authenticator app first if the administrator has none yet.
export async function requireAdmin(request: Request): Promise<AuthUser> {
  const { user, sessionId } = await requireAdminRole(request);
  const factor = await secondFactorState(getDb(), user.id, sessionId);
  if (!factor.enrolled) throw redirect(SECOND_FACTOR_SETUP_PATH);
  if (!factor.verified) throw redirect(SECOND_FACTOR_PATH);
  return user;
}

// A signed-in user without the role a page needs. Recorded, because repeated attempts can mean
// that someone probes pages they should not see.
function forbidden(user: AuthUser, requiredRole: UserRole): Response {
  logAudit("auth.access-denied", { actorId: user.id, requiredRole });
  return new Response("Forbidden", { status: 403 });
}
