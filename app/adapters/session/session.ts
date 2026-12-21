import { redirect } from "react-router";

import { AuthUserSchema, hasRole, type AuthUser, type UserRole } from "../../core/domain/user.ts";
import { getDb } from "../../database/database.ts";
import { getAuth } from "../../lib/auth/auth.server.ts";
import { logAudit } from "../../lib/infra/logging.ts";

export async function getSessionUser(request: Request): Promise<AuthUser | null> {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return null;
  const user = await getDb()
    .selectFrom("user")
    .select(["id", "name", "email", "roles"])
    .where("id", "=", session.user.id)
    .executeTakeFirst();
  return user ? AuthUserSchema.parse(user) : null;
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

export async function requireAdmin(request: Request): Promise<AuthUser> {
  const user = await requireUser(request);
  if (!user.roles.includes("admin")) throw forbidden(user, "admin");
  return user;
}

// A signed-in user without the role a page needs. Recorded, because repeated attempts can mean
// that someone probes pages they should not see.
function forbidden(user: AuthUser, requiredRole: UserRole): Response {
  logAudit("auth.access-denied", { actorId: user.id, requiredRole });
  return new Response("Forbidden", { status: 403 });
}
