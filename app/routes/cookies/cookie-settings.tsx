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
import { consentHeaders, getConsent } from "~/lib/analytics/consent.server";
import { stopPosthog } from "~/lib/analytics/posthog-browser";
import { track } from "~/lib/analytics/track.server";
import { COOKIE_SETTINGS_PATH, COOKIE_SETTINGS_SAVED_PARAM } from "~/lib/web/paths";

import type { Route } from "./+types/cookie-settings";

export const CONSENT_MISSING = "Wählen Sie aus, ob wir Ihre Nutzung analysieren dürfen.";
export const CONSENT_NOT_SAVED =
  "Ihre Antwort konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.";

// The page asks the same question as the cookie banner.
export const handle = { hideCookieBanner: true };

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

  const headers = await consentHeaders(answer === "true");

  // Only the banner says where to return to.
  const source = formData.has("returnTo") ? "banner" : "settings";
  // After a no, the id of the person's browser must not be used any more. This request can still
  // carry the old yes and PostHog's cookie.
  const useSharedId = answer === "false";
  track("responded to cookie banner", { consent: answer, source }, { useSharedId });

  // The banner with JavaScript: React Router reloads the root loader after the answer, which hides
  // the banner, so the person stays where they are.
  if (formData.has("js")) {
    return data({ saved: true }, { headers });
  }

  // Redirects instead of rendering the page, so the next loader reads the cookie that was just set.
  // The banner without JavaScript sends the person back to the page they answered it on.
  return redirect(returnPath(formData.get("returnTo")), { headers });
}

// With JavaScript, a request that fails (no connection, server error) becomes a message where the
// person answered. Without this, React Router would replace the whole page with the error page, and
// what the person had typed on the page below the banner would be lost. The error status also keeps
// React Router from reloading the loaders, which would fail in the same way.
// PostHog stops as soon as a no is saved. The root stops it as well, but only once its loader has run
// again, and never if that fails.
export async function clientAction({ request, serverAction }: Route.ClientActionArgs) {
  const declined = (await request.clone().formData()).get("consent") === "false";
  try {
    const result = await serverAction();
    if (declined) {
      stopPosthog();
    }
    return result;
  } catch (error) {
    if (error instanceof Response) {
      // Not a failure: the settings page redirects after saving, and React Router throws redirects.
      if (declined) {
        stopPosthog();
      }
      throw error;
    }
    return data({ error: CONSENT_NOT_SAVED }, { status: 503 });
  }
}

// Only paths of this app. "//host" and "/\host" would lead to another site.
function returnPath(returnTo: FormDataEntryValue | null): string {
  if (typeof returnTo === "string" && /^\/(?![/\\])/.test(returnTo)) {
    return returnTo;
  }
  return `${COOKIE_SETTINGS_PATH}?${COOKIE_SETTINGS_SAVED_PARAM}`;
}

export default function CookieSettings() {
  const { consent, saved } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  // Only this page's own form can fail. The banner's answer goes to its fetcher, not to the page.
  const error = result && "error" in result ? result.error : undefined;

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
