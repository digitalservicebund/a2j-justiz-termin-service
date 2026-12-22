import { data, Form, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireRole } from "~/adapters/session/session";
import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions } from "~/components/shared/FormLayout";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernStack } from "~/components/shared/kern/KernStack";
import { SETUP_PATH, SETUP_RESPONSE_PATH, setupSitzungstagPath } from "~/lib/web/paths";
import { badRequest } from "~/lib/web/responses";
import { setupBreadcrumbs } from "~/routes/settings/breadcrumbs";
import {
  deleteIntentId,
  DeleteSitzungstagForm,
  HoursFieldset,
  INTENT,
  OptionalLabel,
  USUAL_HOURS_HINT,
  USUAL_HOURS_LABEL,
  ScheduleIntro,
  SitzungstageTable,
} from "~/routes/settings/hearing-schedule";
import {
  loadHearingSchedule,
  removeSitzungstag,
  saveHearingHours,
} from "~/routes/settings/hearing-schedule.server";

// The first step of the setup (Einrichtung): the general Verhandlungszeiten and the Sitzungstage.
// Both are optional, so "Weiter" with empty fields goes on without them.

export async function loader({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  return { user, ...(await loadHearingSchedule(user.id)) };
}

// "Weiter" submits "weiter", the delete buttons of the rows "delete:<id>".
const NEXT = "weiter";

export async function action({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  const formData = await request.formData();
  const intent = formData.get(INTENT);
  if (intent === NEXT) {
    const rejected = await saveHearingHours(user.id, formData);
    if (rejected) return data({ hours: rejected }, { status: 400 });
    return redirect(SETUP_RESPONSE_PATH);
  }
  const id = deleteIntentId(intent);
  if (id === undefined) throw badRequest();
  await removeSitzungstag(user.id, id);
  return redirect(SETUP_PATH);
}

// The form of the times. "Weiter" stands below the table but belongs to it.
const FORM_ID = "einrichtung-verhandlungszeiten";

export default function SetupSchedule() {
  const { user, hours, rows } = useLoaderData<typeof loader>();
  const rejected = useActionData<typeof action>()?.hours;
  const pending = useNavigation().state !== "idle";
  return (
    <AppShell user={user} breadcrumbs={setupBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <KernStack gap="xl">
          <KernStack gap="sm">
            <KernBody size="small" bold>
              Einrichtung
            </KernBody>
            <KernHeading size="large" level={1}>
              Optional: Geben Sie Ihre Verhandlungszeiten und Sitzungstage an
            </KernHeading>
          </KernStack>
          <ScheduleIntro />
          <Form method="post" id={FORM_ID} noValidate>
            <HoursFieldset
              id="verhandlungszeiten-felder"
              legend={<OptionalLabel>{USUAL_HOURS_LABEL}</OptionalLabel>}
              hint={USUAL_HOURS_HINT}
              values={rejected?.values ?? hours}
              errors={rejected?.errors ?? {}}
            />
          </Form>
          <SitzungstageTable
            rows={rows}
            editPath={setupSitzungstagPath}
            pending={pending}
            headingLevel={2}
          />
          <DeleteSitzungstagForm />
          <FormActions>
            <KernButton type="submit" form={FORM_ID} name={INTENT} value={NEXT} disabled={pending}>
              Weiter
            </KernButton>
          </FormActions>
        </KernStack>
      </FlowPage>
    </AppShell>
  );
}
