import { data, Form, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import {
  deleteUser,
  getUser,
  updateUser,
  UserManagementError,
} from "~/adapters/users/users.server";
import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { courtGroups } from "~/core/domain/court/court";
import { getDb } from "~/database/database";
import { ADMIN_USERS_PATH } from "~/lib/web/paths";
import { badRequest, notFound } from "~/lib/web/responses";

import { SAVED } from "./saved";
import { UserFields, type UserFormErrors, type UserFormValues } from "./user-form";
import { parseUserForm } from "./user-form.server";

type Params = { params: { userId?: string } };

const editUserBreadcrumbs = [
  { label: "Benutzerverwaltung", href: ADMIN_USERS_PATH },
  { label: "Person bearbeiten" },
];

async function load(request: Request, { params }: Params) {
  const actor = await requireAdmin(request);
  const target = params.userId ? await getUser(getDb(), params.userId) : undefined;
  if (!target) throw notFound();
  return { actor, target };
}

export async function loader({ request, params }: { request: Request } & Params) {
  const { actor, target } = await load(request, { params });
  return { user: actor, target, groups: courtGroups };
}

const valuesOf = (target: {
  name: string;
  roles: string[];
  courtCode: string | null;
}): UserFormValues => ({
  name: target.name,
  email: "",
  roles: target.roles,
  courtCode: target.courtCode ?? "",
});

type ActionResult = { values: UserFormValues; errors: UserFormErrors; error?: string };

// "update" saves the form, "delete" removes the user. Changing the court moves the user's drafts
// to it; sent Terminanfragen keep theirs.
export async function action({ request, params }: { request: Request } & Params) {
  const { actor, target } = await load(request, { params });
  const formData = await request.formData();
  const intent = formData.get("intent");
  const db = getDb();

  if (intent === "delete") {
    try {
      await deleteUser(db, actor.id, target.id);
    } catch (error) {
      if (error instanceof UserManagementError) {
        return data(
          { values: valuesOf(target), errors: {}, error: error.message } satisfies ActionResult,
          { status: 400 },
        );
      }
      throw error;
    }
    return redirect(`${ADMIN_USERS_PATH}?${SAVED}`);
  }
  if (intent !== "update") throw badRequest();

  // A court once assigned can be changed but not cleared.
  const parsed = parseUserForm(formData, {
    withEmail: false,
    courtAssigned: target.courtCode !== null,
  });
  const { values } = parsed;
  if (parsed.errors) {
    return data({ values, errors: parsed.errors } satisfies ActionResult, { status: 400 });
  }
  try {
    await updateUser(db, actor.id, { id: target.id, ...parsed.user });
  } catch (error) {
    if (error instanceof UserManagementError) {
      return data({ values, errors: {}, error: error.message } satisfies ActionResult, {
        status: 400,
      });
    }
    throw error;
  }
  return redirect(`${ADMIN_USERS_PATH}?${SAVED}`);
}

export default function EditUser() {
  const { user, target, groups } = useLoaderData<typeof loader>();
  const result: ActionResult | undefined = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  const ownAccount = target.id === user.id;

  return (
    <AppShell user={user} breadcrumbs={editUserBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <KernStack gap="xl">
          <FormStack method="post" noValidate>
            <input type="hidden" name="intent" value="update" />
            <KernStack gap="xs">
              <KernHeading size="large" level={1} className="kern-m-none">
                Person bearbeiten
              </KernHeading>
              <KernBody className="kern-m-none">{target.email}</KernBody>
            </KernStack>
            {result?.error && (
              <KernAlert type="error" title="Änderung nicht möglich" message={result.error} />
            )}
            <KernBody className="kern-m-none">
              Änderungen beenden bestehende Sitzungen der Person. Ein neues Gericht gilt auch für
              ihre noch nicht versendeten Terminanfragen.
            </KernBody>
            <UserFields
              values={result?.values ?? valuesOf(target)}
              errors={result?.errors}
              groups={groups}
              withEmail={false}
              ownAccount={ownAccount}
              courtAssigned={target.courtCode !== null}
            />
            <FormActions>
              <KernLinkButton style="secondary" to={ADMIN_USERS_PATH}>
                <KernLabel>Abbrechen</KernLabel>
              </KernLinkButton>
              <KernButton type="submit" disabled={pending}>
                Speichern
              </KernButton>
            </FormActions>
          </FormStack>
          {!ownAccount && (
            <Form method="post">
              <input type="hidden" name="intent" value="delete" />
              <KernButton type="submit" style="secondary" disabled={pending}>
                Benutzer löschen
              </KernButton>
            </Form>
          )}
        </KernStack>
      </FlowPage>
    </AppShell>
  );
}
