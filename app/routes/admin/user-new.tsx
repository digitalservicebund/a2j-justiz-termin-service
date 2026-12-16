import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import { DuplicateEmailError, insertUser } from "~/adapters/users/users.server";
import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { courtGroups } from "~/core/domain/court/court";
import type { CourtSearch } from "~/core/domain/court/court-search";
import { getDb } from "~/database/database";
import { readCourtSearch } from "~/lib/web/court-field";
import { ADMIN_PATH, type NewUserKind } from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import {
  UserFields,
  userFormHeadings,
  type UserFormErrors,
  type UserFormValues,
} from "./user-form";
import { parseUserForm } from "./user-form.server";

import "./admin.css";

const newUserBreadcrumbs = [
  { label: "Administration", href: ADMIN_PATH },
  { label: "Person hinzufügen" },
];

const emptyUser: UserFormValues = { name: "", email: "", courtCode: "" };

// The page adds a judge ("richter") or an administrator ("admin"), which the address says.
function kindOf(params: { kind?: string }): NewUserKind {
  if (params.kind === "richter" || params.kind === "admin") return params.kind;
  throw notFound();
}

export async function loader({ request, params }: { request: Request; params: { kind?: string } }) {
  const user = await requireAdmin(request);
  const kind = kindOf(params);
  // Only a judge's form has a court field, so only it needs the courts.
  return { user, kind, groups: kind === "richter" ? courtGroups : [] };
}

type ActionResult = { values: UserFormValues; errors: UserFormErrors; search?: CourtSearch };

const rejected = (result: ActionResult) => data(result, { status: 400 });

export async function action({ request, params }: { request: Request; params: { kind?: string } }) {
  const actor = await requireAdmin(request);
  const kind = kindOf(params);
  const formData = await request.formData();
  const parsed = parseUserForm(formData, kind);
  const { values } = parsed;
  // Without JavaScript the court is searched on the server first; the form comes back as typed.
  const search = kind === "richter" ? readCourtSearch(formData) : null;
  if (search) {
    const searched: ActionResult = { values, errors: {}, search };
    return searched;
  }
  if (parsed.errors) return rejected({ values, errors: parsed.errors });

  try {
    await insertUser(getDb(), actor.id, parsed.user);
  } catch (error) {
    if (error instanceof DuplicateEmailError) {
      return rejected({ values, errors: { email: error.message } });
    }
    throw error;
  }
  return redirect(ADMIN_PATH);
}

export default function NewUser() {
  const { user, kind, groups } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";

  return (
    <AppShell user={user} breadcrumbs={newUserBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          <KernHeading size="large" level={1}>
            {userFormHeadings[kind]}
          </KernHeading>
          <UserFields
            kind={kind}
            values={result?.values ?? emptyUser}
            errors={result?.errors}
            groups={groups}
            search={result?.search}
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
      </FlowPage>
    </AppShell>
  );
}
