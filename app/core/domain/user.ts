import { z } from "zod";

/**
 * Exported so tests can iterate over every role via `UserRoleSchema.options`.
 * Production code only uses it inside this module, so `knip --production` would
 * report it as unused.
 * @public
 */
export const UserRoleSchema = z.enum(["admin", "richter"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const AuthUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  roles: z
    .array(UserRoleSchema)
    .min(1)
    .refine((roles) => new Set(roles).size === roles.length, {
      message: "Rollen dürfen nicht mehrfach vergeben werden.",
    }),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

// Roles of users who sign up themselves through an allowed domain.
export const SELF_SIGNUP_ROLES: UserRole[] = ["richter"];

// The roles are independent: an administrator manages people and domains, a judge
// ("richter") makes Terminanfragen. A user can have both, and an administrator is no judge
// unless they also have that role.
export function hasRole(user: AuthUser, role: UserRole): boolean {
  return user.roles.includes(role);
}

// The roles that follow from the fields of the administration: a court makes a person a judge,
// as a judge always has one and nobody else does.
export function rolesFrom({
  admin,
  courtCode,
}: {
  admin: boolean;
  courtCode: string | null;
}): UserRole[] {
  const roles: UserRole[] = [];
  if (admin) roles.push("admin");
  if (courtCode !== null) roles.push("richter");
  return roles;
}

// The name is optional: without one it stays empty.
export const NewUserSchema = AuthUserSchema.omit({ id: true }).extend({
  name: z.string().trim().max(200),
  email: z.string().trim().toLowerCase().pipe(z.email()),
});
