import { z } from "zod";

import type { UserRole } from "~/core/domain/user";
import { parseCourtField, type CourtField } from "~/lib/web/court-field";
import { COURT_FIELD } from "~/lib/web/court-form";
import type { NewUserKind } from "~/lib/web/paths";

import { userFormMessages, type UserFormErrors, type UserFormValues } from "./user-form";

export type ParsedUserForm =
  | {
      values: UserFormValues;
      errors?: undefined;
      user: { name: string; email: string; roles: UserRole[]; courtCode: string | null };
    }
  | { values: UserFormValues; errors: UserFormErrors; user?: undefined };

const NameSchema = z.string().trim().max(200);
const EmailSchema = z.string().trim().toLowerCase().pipe(z.email());

const rolesOf: Record<NewUserKind, UserRole[]> = { richter: ["richter"], admin: ["admin"] };

// Reads the form of a new judge or administrator as typed, so a rejected submit shows it again, and
// checks every field. The name is optional. A judge needs a court; an administrator gets
// Testgericht, so their form has no court field.
export function parseUserForm(formData: FormData, kind: NewUserKind): ParsedUserForm {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const values: UserFormValues = {
    name: text("name"),
    email: text("email"),
    courtCode: kind === "richter" ? text(COURT_FIELD) : "",
  };

  const errors: UserFormErrors = {};
  const name = NameSchema.safeParse(values.name);
  if (!name.success) errors.name = userFormMessages.name;
  const email = EmailSchema.safeParse(values.email);
  if (values.email.trim() === "") errors.email = userFormMessages.emailRequired;
  else if (!email.success) errors.email = userFormMessages.emailInvalid;
  const court: CourtField =
    kind === "richter" ? parseCourtField(values.courtCode, { required: true }) : { code: null };
  if (court.problem !== undefined) errors.court = court.problem;

  if (!name.success || !email.success || court.problem !== undefined) return { values, errors };
  return {
    values,
    user: { name: name.data, email: email.data, roles: rolesOf[kind], courtCode: court.code },
  };
}
