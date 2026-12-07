import { z } from "zod";

import type { ParticipantContact } from "~/adapters/appointments/participants.server";
import { isSafeId } from "~/lib/infra/erv-versand/erv-versand-messages";
import type { ContactMethod } from "~/lib/web/paths";

export const MAX_PARTICIPANTS = 20;
const MAX_EMAIL_LENGTH = 254;
const MAX_SAFE_ID_LENGTH = 255;
const MAX_NAME_LENGTH = 100;

export const participantMessages = {
  emailRequired: "Geben Sie eine E-Mail-Adresse an.",
  emailInvalid: "Geben Sie eine gültige E-Mail-Adresse an.",
  emailTooLong: `Die E-Mail-Adresse darf höchstens ${MAX_EMAIL_LENGTH} Zeichen lang sein.`,
  safeIdRequired: "Geben Sie eine SAFE-ID an.",
  safeIdInvalid: "Geben Sie eine gültige SAFE-ID an.",
  safeIdTooLong: `Die SAFE-ID darf höchstens ${MAX_SAFE_ID_LENGTH} Zeichen lang sein.`,
  nameTooLong: `Der Name darf höchstens ${MAX_NAME_LENGTH} Zeichen lang sein.`,
  tooManyParticipants: `Sie können höchstens ${MAX_PARTICIPANTS} Personen angeben.`,
};

// The page of a person asks for one way to reach them, the SAFE-ID or the e-mail address, and for
// the name. `contact` is that way, as typed.
export type ParticipantFields = { contact: string; name: string };
export type ParticipantErrors = { contact?: string; name?: string };

export const emptyParticipant: ParticipantFields = { contact: "", name: "" };

// The name of the form field that holds the way to reach the person.
export const contactField = (method: ContactMethod) => (method === "safe-id" ? "safeId" : "email");

export function parseParticipantForm(form: FormData, method: ContactMethod): ParticipantFields {
  const read = (field: string) => {
    const value = form.get(field);
    return typeof value === "string" ? value : "";
  };
  return { contact: read(contactField(method)), name: read("name") };
}

function emailProblem(email: string) {
  if (email === "") return participantMessages.emailRequired;
  if (email.length > MAX_EMAIL_LENGTH) return participantMessages.emailTooLong;
  if (!z.email().safeParse(email).success) return participantMessages.emailInvalid;
  return undefined;
}

// The same check as before an invitation is sent through the ERV.
function safeIdProblem(safeId: string) {
  if (safeId === "") return participantMessages.safeIdRequired;
  if (safeId.length > MAX_SAFE_ID_LENGTH) return participantMessages.safeIdTooLong;
  if (!isSafeId(safeId)) return participantMessages.safeIdInvalid;
  return undefined;
}

// Each page needs its way to reach the person; the name is optional. Several people may share an
// address, a SAFE-ID or a name, so nothing is compared with the others. Addresses are stored in
// lower case. A SAFE-ID is kept as entered, apart from surrounding spaces.
export function validateParticipant(
  method: ContactMethod,
  fields: ParticipantFields,
): { success: true; value: ParticipantContact } | { success: false; errors: ParticipantErrors } {
  const contact = method === "e-mail" ? fields.contact.trim().toLowerCase() : fields.contact.trim();
  const name = fields.name.trim();
  const errors: ParticipantErrors = {};

  const problem = method === "e-mail" ? emailProblem(contact) : safeIdProblem(contact);
  if (problem) errors.contact = problem;
  if (name.length > MAX_NAME_LENGTH) errors.name = participantMessages.nameTooLong;

  if (Object.keys(errors).length > 0) return { success: false, errors };
  const value = name || null;
  return {
    success: true,
    value: method === "e-mail" ? { email: contact, name: value } : { safeId: contact, name: value },
  };
}
