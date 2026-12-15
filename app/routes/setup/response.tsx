import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireRole } from "~/adapters/session/session";
import { completeSetup, getResponseWorkingDays } from "~/adapters/users/richter.server";
import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { getDb } from "~/database/database";
import { logAudit } from "~/lib/infra/logging";
import { SETUP_DONE_PATH, SETUP_PATH } from "~/lib/web/paths";
import { setupBreadcrumbs } from "~/routes/settings/breadcrumbs";
import { ResponseWorkingDaysStepper } from "~/routes/settings/response-working-days";
import { saveResponseWorkingDays } from "~/routes/settings/response-working-days.server";

// The second and last step of the setup (Einrichtung): how many working days after today the draft
// page proposes as the Rückmeldedatum. "Weiter" finishes the setup.

export async function loader({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  return { user, responseWorkingDays: await getResponseWorkingDays(getDb(), user.id) };
}

export async function action({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  // An emptied field keeps the number the judge has, as the step is optional.
  const rejected = await saveResponseWorkingDays(user.id, await request.formData(), {
    keepWhenEmpty: true,
  });
  if (rejected) return data({ responseWorkingDays: rejected }, { status: 400 });
  await completeSetup(getDb(), user.id, Temporal.Now.instant());
  logAudit("setup.completed", { actorId: user.id });
  return redirect(SETUP_DONE_PATH);
}

export default function SetupResponseDeadline() {
  const { user, responseWorkingDays } = useLoaderData<typeof loader>();
  const rejected = useActionData<typeof action>()?.responseWorkingDays;
  const pending = useNavigation().state !== "idle";
  return (
    <AppShell user={user} breadcrumbs={setupBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          <KernStack gap="sm">
            <KernBody size="small" bold>
              Einrichtung
            </KernBody>
            <KernHeading size="large" level={1}>
              Innerhalb von wie vielen Werktagen sollen Verfahrensbeteiligte standardmäßig
              spätestens ihre Verfügbarkeiten angeben?
            </KernHeading>
          </KernStack>
          <KernStack gap="md">
            <KernBody className="kern-m-none">
              Verfahrensbeteiligte werden am letzten Tag daran erinnert, ihre Verfügbarkeiten zu
              teilen. Sobald das Rückmeldedatum erreicht wurde, werden Sie benachrichtigt. Sie
              werden auch benachrichtigt, falls schon vorher alle Verfahrensbeteiligte ihre
              Verfügbarkeiten angeben.
            </KernBody>
            <KernBody className="kern-m-none">
              Wenn Sie eine Terminanfrage erstellen, schlagen wir als Rückmeldedatum den letzten
              dieser Tage vor, heute mitgezählt. Wochenenden und Feiertage am Gericht zählen nicht
              mit.
            </KernBody>
            <KernBody className="kern-m-none">
              Bei der Erstellung der Terminanfrage können Sie das Rückmeldedatum auch individuell
              anpassen.
            </KernBody>
          </KernStack>
          <ResponseWorkingDaysStepper
            value={rejected?.value ?? String(responseWorkingDays)}
            error={rejected?.problem}
          />
          <FormActions>
            <KernLinkButton style="secondary" to={SETUP_PATH}>
              <KernLabel>Zurück</KernLabel>
            </KernLinkButton>
            <KernButton type="submit" disabled={pending}>
              Weiter
            </KernButton>
          </FormActions>
        </FormStack>
      </FlowPage>
    </AppShell>
  );
}
