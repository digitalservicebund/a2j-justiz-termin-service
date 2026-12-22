import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFieldset } from "~/components/shared/kern/KernFieldset";
import { KernFormCheck } from "~/components/shared/kern/KernFormCheck";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { consentCookieHeader, getConsent } from "~/lib/analytics/consent.server";
import { COOKIE_SETTINGS_PATH, COOKIE_SETTINGS_SAVED_PARAM } from "~/lib/web/paths";

import type { Route } from "./+types/cookie-settings";

export const CONSENT_MISSING = "Wählen Sie aus, ob wir Ihre Nutzung analysieren dürfen.";

export async function loader({ request }: Route.LoaderArgs) {
  return {
    consent: await getConsent(request),
    saved: new URL(request.url).searchParams.has(COOKIE_SETTINGS_SAVED_PARAM),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  const answer = formData.get("consent");

  if (answer !== "true" && answer !== "false") {
    return data({ error: CONSENT_MISSING }, { status: 400 });
  }

  // Redirects instead of rendering the page, so its loader reads the cookie that was just set.
  const headers = { "Set-Cookie": await consentCookieHeader(answer === "true") };
  return redirect(`${COOKIE_SETTINGS_PATH}?${COOKIE_SETTINGS_SAVED_PARAM}`, { headers });
}

export default function CookieSettings() {
  const { consent, saved } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  const error = result?.error;

  return (
    <AppShell breadcrumbs={[{ label: "Cookie-Einstellungen" }]}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          {saved && <KernAlert type="success" title="Ihre Einstellung wurde gespeichert." />}
          <KernHeading size="large" level={1}>
            Cookie-Einstellungen
          </KernHeading>
          <KernBody>
            Mit Ihrer Zustimmung erfassen wir, wie Sie diesen Service nutzen, um ihn zu verbessern.
            Sie können Ihre Entscheidung hier jederzeit ändern.
          </KernBody>
          <KernFieldset id="consent" legend="Dürfen wir Ihre Nutzung analysieren?" error={error}>
            <KernFormCheck
              id="consent-yes"
              type="radio"
              name="consent"
              value="true"
              label="Ja"
              invalid={Boolean(error)}
              defaultChecked={consent === true}
            />
            <KernFormCheck
              id="consent-no"
              type="radio"
              name="consent"
              value="false"
              label="Nein"
              invalid={Boolean(error)}
              defaultChecked={consent === false}
            />
          </KernFieldset>
          <FormActions>
            <KernButton type="submit" disabled={pending}>
              Speichern
            </KernButton>
          </FormActions>
        </FormStack>
      </FlowPage>
    </AppShell>
  );
}
