import type { CaptureResult, PostHog, PostHogConfig } from "posthog-js";

import { ANALYTICS_APP, POSTHOG_COOKIE, POSTHOG_OPT_IN_KEY, type PosthogConfig } from "./config.ts";
import { scrubDeep, scrubPath } from "./scrub-urls.ts";

// What is sent of an event, or null to send nothing. A page that no route matches, such as a
// mistyped address, says nothing about the usage and would only add noise.
function cleanEvent(event: CaptureResult | null): CaptureResult | null {
  if (!event || scrubPath(String(event.properties.$pathname)) === undefined) return null;
  return scrubDeep({ ...event, properties: { ...event.properties, app: ANALYTICS_APP } });
}

const posthogOptions = (apiHost: string): Partial<PostHogConfig> => ({
  api_host: apiHost,

  // Own cookie and opt-in state, in case another application on the domain uses the same project.
  persistence_name: ANALYTICS_APP,
  consent_persistence_name: POSTHOG_OPT_IN_KEY,

  // Consent: nothing is stored or sent before opt_in_capturing().
  opt_out_capturing_by_default: true,
  opt_out_persistence_by_default: true,
  cross_subdomain_cookie: false,
  secure_cookie: globalThis.location.protocol === "https:",

  // Page views on client-side navigation too, not only on full page loads.
  capture_pageview: "history_change",

  // Privacy: tokens are in URLs, names and e-mail addresses are in texts and attributes.
  before_send: cleanEvent,
  mask_all_text: true,
  mask_all_element_attributes: true,
  capture_heatmaps: false,
  person_profiles: "identified_only",

  // With either of these on, the SDK writes the first URL and referrer as they are, with a survey
  // token, into the ph_jts cookie. before_send does not see that, and the browser sends the cookie
  // to every application on the domain.
  save_campaign_params: false,
  save_referrer: false,

  // No session replay, even if the project has it on: a recording would show names and tokens, and
  // before_send does not cover it.
  disable_session_recording: true,

  // No further scripts are loaded from the proxy, such as the session recorder.
  disable_external_dependency_loading: true,

  // PostHog must not show its own survey popups.
  disable_surveys_automatic_display: true,
  advanced_only_evaluate_survey_feature_flags: true,
});

let client: PostHog | undefined;
let consented = false;

// Loads PostHog and starts capturing. Only call it with consent: the dynamic import keeps the SDK
// away from everyone else, so other files may only use `import type` for posthog-js.
export async function startPosthog({ apiKey, apiHost }: PosthogConfig): Promise<void> {
  consented = true;
  const { default: posthog } = await import("posthog-js");
  // Consent can be withdrawn while the SDK is loading.
  if (!consented) return;
  client ??= posthog.init(apiKey, posthogOptions(apiHost));
  // Still opted in from an earlier page, which keeps the ids.
  if (!client.has_opted_out_capturing()) return;
  // The SDK has the ids from before a withdrawal in memory. A new consent gets new ones.
  client.reset(true);
  client.opt_in_capturing();
}

// Without consent: stops capturing and deletes what PostHog stored, also when it does not run here.
export function stopPosthog(): void {
  consented = false;
  client?.opt_out_capturing();
  // The server deletes the cookie as well (consent.server.ts), but not when the consent expired.
  document.cookie = `${POSTHOG_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  try {
    // Without this entry PostHog is opted out by default. Other open tabs read it before every
    // event, so they stop too.
    localStorage.removeItem(POSTHOG_OPT_IN_KEY);
    localStorage.removeItem(POSTHOG_COOKIE);
  } catch {
    // The browser blocks the local storage, so there is nothing to delete in it.
  }
}
