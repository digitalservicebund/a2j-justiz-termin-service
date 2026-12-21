import { useEffect, useId, useRef } from "react";
import { data, Form, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import { findUser, updateUser, UserManagementError } from "~/adapters/users/users.server";
import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { courtGroups } from "~/core/domain/court/court";
import { getDb } from "~/database/database";
import { COURT_FIELD } from "~/lib/web/court-form";
import { supportsInvokerCommands } from "~/lib/web/invoker-commands";
import { ADMIN_PATH } from "~/lib/web/paths";

import { ADMIN_FIELD, UserFields, userFormHeadings, type UserFormValues } from "./user-form";
import { parseEditForm } from "./user-form.server";

import "~/components/shared/ConfirmDeleteButton.css";
import "./admin.css";

const editBreadcrumbs = [
  { label: "Administration", href: ADMIN_PATH },
  { label: "Person bearbeiten" },
];

// Sent by the dialog that confirms taking the role of a judge away.
export const CONFIRMED_FIELD = "rolle-entfernen";

type Params = { userId?: string };

// The person to edit. Someone deleted in the meantime is simply gone: the page goes back to the
// administration, as after deleting.
async function personOf(params: Params) {
  const person = params.userId ? await findUser(getDb(), params.userId) : undefined;
  if (!person) throw redirect(ADMIN_PATH);
  return person;
}

export async function loader({ request, params }: { request: Request; params: Params }) {
  const user = await requireAdmin(request);
  const person = await personOf(params);
  const values: UserFormValues = {
    name: person.name,
    email: person.email,
    courtCode: person.courtCode ?? "",
    admin: person.roles.includes("admin"),
  };
  return { user, values, self: person.id === user.id, groups: courtGroups };
}

export async function action({ request, params }: { request: Request; params: Params }) {
  const actor = await requireAdmin(request);
  const person = await personOf(params);
  const form = await request.formData();
  const parsed = parseEditForm(form, { email: person.email, self: person.id === actor.id });
  const { values } = parsed;
  if (parsed.errors) return data({ values, errors: parsed.errors }, { status: 400 });

  // Taking the court away takes the role of a judge away. The page asks first, as the person's
  // Terminanfragen are then out of their sight.
  const removesJudge = person.courtCode !== null && parsed.changes.courtCode === null;
  if (removesJudge && form.get(CONFIRMED_FIELD) !== "ja") {
    // A new id for every question, so the dialog opens again after "Abbrechen" and "Speichern".
    return { values, errors: {}, confirmRemoveJudge: crypto.randomUUID() };
  }

  try {
    await updateUser(getDb(), actor.id, { id: person.id, ...parsed.changes });
  } catch (error) {
    // The form checks the same rules first, so this is a request that bypassed it.
    if (error instanceof UserManagementError) {
      return data({ values, errors: { court: error.message } }, { status: 400 });
    }
    throw error;
  }
  return redirect(ADMIN_PATH);
}

export default function EditUser() {
  const { user, values: stored, self, groups } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  const values = result?.values ?? stored;

  return (
    <AppShell user={user} breadcrumbs={editBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          <KernHeading size="large" level={1}>
            {userFormHeadings.edit}
          </KernHeading>
          <UserFields
            mode={{ kind: "edit", self }}
            values={values}
            errors={result?.errors}
            groups={groups}
          />
          <FormActions>
            <KernLinkButton style="secondary" to={ADMIN_PATH}>
              <KernLabel>Abbrechen</KernLabel>
            </KernLinkButton>
            <KernButton type="submit" disabled={pending}>
              Speichern
            </KernButton>
          </FormActions>
        </FormStack>
        {result && "confirmRemoveJudge" in result && (
          <RemoveJudgeDialog
            key={result.confirmRemoveJudge}
            values={result.values}
            pending={pending}
          />
        )}
      </FlowPage>
    </AppShell>
  );
}

// Asks before the role of a judge goes. It opens as soon as the action asks for it and sends the
// same changes again, confirmed. "Abbrechen", the safe choice, is its first button, so it takes
// the focus; it closes the dialog and leaves the form as it was typed.
function RemoveJudgeDialog({
  values,
  pending,
}: Readonly<{ values: UserFormValues; pending: boolean }>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const dialogId = useId();
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialogRef}
      id={dialogId}
      className="kern-dialog confirm-delete__dialog"
      aria-labelledby={titleId}
    >
      <Form method="post" replace>
        <input type="hidden" name="name" value={values.name} />
        {values.admin && <input type="hidden" name={ADMIN_FIELD} value="on" />}
        <input type="hidden" name={COURT_FIELD} value="" />
        <input type="hidden" name={CONFIRMED_FIELD} value="ja" />
        <header className="kern-dialog__header">
          <h2 id={titleId} className="kern-title">
            Rolle Richter:in entfernen?
          </h2>
        </header>
        <section className="kern-dialog__body">
          <p className="kern-body">
            {values.email} ist dann keine Richterin oder kein Richter mehr. Die Terminanfragen der
            Person bleiben bestehen, sind aber nicht mehr sichtbar.
          </p>
        </section>
        <footer className="kern-dialog__footer">
          <KernButton
            type="button"
            style="secondary"
            command="close"
            commandfor={dialogId}
            onClick={() => {
              if (!supportsInvokerCommands()) dialogRef.current?.close();
            }}
          >
            Abbrechen
          </KernButton>
          <KernButton type="submit" disabled={pending}>
            Rolle entfernen
          </KernButton>
        </footer>
      </Form>
    </dialog>
  );
}
