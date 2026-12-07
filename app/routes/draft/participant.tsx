import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import {
  addDraftParticipant,
  listParticipants,
  updateDraftParticipant,
  type DraftParticipant,
} from "~/adapters/appointments/participants.server";
import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { FieldColumn, FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { getDb } from "~/database/database";
import { requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import {
  CONTACT_METHOD_PARAM,
  CONTACT_METHODS,
  draftPath,
  NEW_ITEM,
  OVERVIEW_PATH,
  type ContactMethod,
} from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import {
  contactField,
  emptyParticipant,
  MAX_PARTICIPANTS,
  parseParticipantForm,
  participantMessages,
  validateParticipant,
  type ParticipantErrors,
  type ParticipantFields,
} from "./participant.schema";

import "./draft.css";

type Params = { params: { appointmentId?: string; participantId?: string } };

// Only a draft can be changed.
async function loadDraft(request: Request, { params }: Params) {
  const { user, appointment } = await requireOwnAppointment(request, params, {
    status: "draft",
    otherwise: OVERVIEW_PATH,
  });
  return {
    user,
    appointment,
    participants: await listParticipants(getDb(), user.id, appointment.id),
  };
}

const isContactMethod = (value: string | null): value is ContactMethod =>
  (CONTACT_METHODS as ReadonlyArray<string | null>).includes(value);

// The person the page is for and the way to reach them it asks for. A new person comes with the
// way in the URL. An existing one is asked for the SAFE-ID if they have one, else for the address,
// so a person added with both keeps the address and a person with only a name has to get one.
// Throws 404 for a person who is not in the draft and for a new one without a known way.
function personOf(
  request: Request,
  participants: readonly DraftParticipant[],
  participantId: string | undefined,
) {
  if (participantId === NEW_ITEM) {
    const method = new URL(request.url).searchParams.get(CONTACT_METHOD_PARAM);
    if (!isContactMethod(method)) throw notFound();
    return { person: undefined, method };
  }
  const person = participants.find((candidate) => candidate.id === participantId);
  if (!person) throw notFound();
  return { person, method: person.safeId ? "safe-id" : "e-mail" } as const;
}

export async function loader({ request, params }: { request: Request } & Params) {
  const { user, appointment, participants } = await loadDraft(request, { params });
  const { person, method } = personOf(request, participants, params.participantId);

  return {
    user,
    cancelHref: draftPath(appointment.id),
    method,
    values: {
      contact: (method === "safe-id" ? person?.safeId : person?.email) ?? "",
      name: person?.name ?? "",
    } satisfies ParticipantFields,
  };
}

type ActionResult = { values: ParticipantFields; errors: ParticipantErrors };

export async function action({ request, params }: { request: Request } & Params) {
  const { user, appointment, participants } = await loadDraft(request, { params });
  const db = getDb();
  const { person, method } = personOf(request, participants, params.participantId);
  const values = parseParticipantForm(await request.formData(), method);
  const reject = (errors: ParticipantErrors) =>
    data({ values, errors } satisfies ActionResult, { status: 400 });

  if (!person && participants.length >= MAX_PARTICIPANTS) {
    return reject({ contact: participantMessages.tooManyParticipants });
  }

  const result = validateParticipant(method, values);
  if (!result.success) return reject(result.errors);

  const saved = person
    ? await updateDraftParticipant(db, user.id, appointment.id, person.id, result.value)
    : await addDraftParticipant(db, user.id, appointment.id, result.value);
  if (!saved) throw notFound();
  return redirect(draftPath(appointment.id));
}

// What the page says for each way to reach a person.
const texts = {
  "safe-id": {
    question: "Wie lautet die SAFE-ID der Person?",
    label: "SAFE-ID",
    nameHint: "Ergänzen Sie den Namen, wenn Sie keine persönliche SAFE-ID der Person haben.",
  },
  "e-mail": {
    question: "Wie lautet die E-Mail-Adresse der Person?",
    label: "E-Mail-Adresse",
    nameHint: "Ergänzen Sie den Namen, wenn Sie keine persönliche E-Mail-Adresse der Person haben.",
  },
} satisfies Record<ContactMethod, unknown>;

export default function CreateTerminParticipant() {
  const { user, cancelHref, method, values: saved } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";

  // What the user just submitted wins over the saved person.
  const values = result?.values ?? saved ?? emptyParticipant;
  const errors = result?.errors ?? {};
  const field = contactField(method);
  const text = texts[method];

  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          <KernStack gap="xs">
            <KernBody className="kern-m-none" size="small" bold>
              Verfahrensbeteiligte
            </KernBody>
            <KernHeading className="kern-m-none" size="large" level={1}>
              {text.question}
            </KernHeading>
          </KernStack>

          <KernStack gap="xl" className="create-termin__person-fields">
            <FieldColumn size="medium">
              <KernFormInput
                id={field}
                name={field}
                type={method === "e-mail" ? "email" : "text"}
                label={text.label}
                error={errors.contact}
                autoComplete="off"
                spellCheck={method === "safe-id" ? false : undefined}
                defaultValue={values.contact}
                // Remounts when a rejected submit brings back what was typed.
                key={`${field}-${values.contact}`}
              />
            </FieldColumn>
            <FieldColumn size="medium">
              <KernFormInput
                id="name"
                name="name"
                label={
                  <>
                    Name <span className="create-termin__optional">- Optional</span>
                  </>
                }
                hint={text.nameHint}
                error={errors.name}
                autoComplete="off"
                defaultValue={values.name}
                key={`name-${values.name}`}
              />
            </FieldColumn>
          </KernStack>

          <FormActions>
            <KernLinkButton style="secondary" to={cancelHref}>
              <KernLabel>Abbrechen</KernLabel>
            </KernLinkButton>
            <KernButton type="submit" disabled={pending}>
              Speichern
            </KernButton>
          </FormActions>
        </FormStack>
      </FlowPage>
    </AppShell>
  );
}
