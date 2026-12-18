import { z } from "zod";

import { rolesFrom, type UserRole } from "~/core/domain/user";
import { parseCourtField, type CourtField } from "~/lib/web/court-field";
import { COURT_FIELD } from "~/lib/web/court-form";
import type { NewUserKind } from "~/lib/web/paths";

import {
  ADMIN_FIELD,
  userFormMessages,
  type UserFormErrors,
  type UserFormValues,
} from "./user-form";

export type ParsedUserForm =
  | {
      values: UserFormValues;
      errors?: undefined;
      user: { name: string; email: string; roles: UserRole[]; courtCode: string | null };
    }
  | { values: UserFormValues; errors: UserFormErrors; user?: undefined };

export type ParsedEditForm =
  | {
      values: UserFormValues;
      errors?: undefined;
      changes: { name: string; admin: boolean; courtCode: string | null };
    }
  | { values: UserFormValues; errors: UserFormErrors; changes?: undefined };

const NameSchema = z.string().trim().max(200);
const EmailSchema = z.string().trim().toLowerCase().pipe(z.email());

const textOf = (formData: FormData) => (name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

// Reads the form of a new judge or administrator as typed, so a rejected submit shows it again, and
// checks every field. The name is optional. A judge needs a court. An administrator may have one,
// which makes them a judge as well.
export function parseUserForm(formData: FormData, kind: NewUserKind): ParsedUserForm {
  const text = textOf(formData);
  const admin = kind === "admin";
  const values: UserFormValues = {
    name: text("name"),
    email: text("email"),
    courtCode: text(COURT_FIELD),
    admin,
  };

  const errors: UserFormErrors = {};
  const name = NameSchema.safeParse(values.name);
  if (!name.success) errors.name = userFormMessages.name;
  const email = EmailSchema.safeParse(values.email);
  if (values.email.trim() === "") errors.email = userFormMessages.emailRequired;
  else if (!email.success) errors.email = userFormMessages.emailInvalid;
  const court: CourtField = parseCourtField(values.courtCode, { required: !admin });
  if (court.problem !== undefined) errors.court = court.problem;

  if (!name.success || !email.success || court.problem !== undefined) return { values, errors };
  return {
    values,
    user: {
      name: name.data,
      email: email.data,
      roles: rolesFrom({ admin, courtCode: court.code }),
      courtCode: court.code,
    },
  };
}

// Reads the form of the edit page. The address is not part of it. A person needs a court or the
// role admin. The signed-in administrator keeps the role admin: their checkbox is disabled, so it
// sends nothing.
export function parseEditForm(
  formData: FormData,
  { email, self }: { email: string; self: boolean },
): ParsedEditForm {
  const text = textOf(formData);
  const admin = self || formData.get(ADMIN_FIELD) === "on";
  const values: UserFormValues = { name: text("name"), email, courtCode: text(COURT_FIELD), admin };

  const errors: UserFormErrors = {};
  const name = NameSchema.safeParse(values.name);
  if (!name.success) errors.name = userFormMessages.name;
  const court: CourtField = parseCourtField(values.courtCode, { required: false });
  if (court.problem !== undefined) errors.court = court.problem;
  else if (court.code === null && !admin) errors.court = userFormMessages.noRole;

  if (!name.success || court.problem !== undefined || errors.court !== undefined) {
    return { values, errors };
  }
  return { values, changes: { name: name.data, admin, courtCode: court.code } };
}
