import { z } from "zod";

import { UserRoleSchema, type UserRole } from "~/core/domain/user";
import { parseCourtField } from "~/lib/web/court-field";
import { COURT_FIELD } from "~/lib/web/court-form";

import { userFormMessages, type UserFormErrors, type UserFormValues } from "./user-form";

export type ParsedUserForm =
  | {
      values: UserFormValues;
      errors?: undefined;
      user: { name: string; email: string; roles: UserRole[]; courtCode: string | null };
    }
  | { values: UserFormValues; errors: UserFormErrors; user?: undefined };

const NameSchema = z.string().trim().min(1).max(200);
const EmailSchema = z.string().trim().toLowerCase().pipe(z.email());

// Reads the form of a user as typed, so a rejected submit shows it again, and checks every field.
// The court is required for the role richter, and for a user who has one already: an administrator
// can change an assigned court but not clear it. Without the role richter the court stays with the
// user, so it is back when the role is given again.
export function parseUserForm(
  formData: FormData,
  { withEmail, courtAssigned = false }: { withEmail: boolean; courtAssigned?: boolean },
): ParsedUserForm {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const values: UserFormValues = {
    name: text("name"),
    email: withEmail ? text("email") : "",
    roles: formData.getAll("roles").filter((role) => typeof role === "string"),
    courtCode: text(COURT_FIELD),
  };

  const errors: UserFormErrors = {};
  const name = NameSchema.safeParse(values.name);
  if (!name.success) errors.name = userFormMessages.name;
  const email = EmailSchema.safeParse(values.email);
  if (withEmail && !email.success) errors.email = userFormMessages.email;
  const roles = z
    .array(UserRoleSchema)
    .min(1)
    .refine((list) => new Set(list).size === list.length)
    .safeParse(values.roles);
  if (!roles.success) errors.roles = userFormMessages.roles;
  const court = parseCourtField(values.courtCode, {
    required: courtAssigned || (roles.success && roles.data.includes("richter")),
  });
  if (court.problem !== undefined) errors.court = court.problem;

  if (
    !name.success ||
    !roles.success ||
    court.problem !== undefined ||
    Object.keys(errors).length
  ) {
    return { values, errors };
  }
  return {
    values,
    user: {
      name: name.data,
      email: email.success ? email.data : "",
      roles: roles.data,
      courtCode: court.code,
    },
  };
}
