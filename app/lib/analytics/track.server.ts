import { PostHog } from "posthog-node";

import { log } from "../infra/logging.ts";
import { ANALYTICS_APP, getPosthogConfig } from "./config.ts";
import { getAnalyticsContext } from "./request-context.server.ts";
import { scrubDeep } from "./scrub-urls.ts";

// Only counts, flags and fixed words. Never ids, names, e-mail addresses, Aktenzeichen or tokens.
export type EventProperties = Record<string, string | number | boolean>;

let client: PostHog | undefined;

// Undefined when PostHog is off. The client collects events and sends them in the background.
function getClient(): PostHog | undefined {
  const config = getPosthogConfig();
  if (!config) {
    return undefined;
  }

  if (!client) {
    client = new PostHog(config.apiKey, { host: config.apiHost });
    client.on("error", (error: unknown) => log.warn({ err: error }, "PostHog request failed"));
  }
  return client;
}

// The id of everyone whose browser id is not known or must not be used.
function sharedId(): string {
  const environment = process.env.DEPLOYMENT_ENVIRONMENT || "unknown";
  return `${ANALYTICS_APP}-${environment}`;
}

// Sends an event from the server. Never throws and does not wait for PostHog, so it cannot break or
// delay a request. With consent the event belongs to the person's browser events, otherwise it goes
// out under the shared id. `useSharedId` does that even if the browser id is known.
export function track(
  event: string,
  properties: EventProperties = {},
  { useSharedId = false }: { useSharedId?: boolean } = {},
): void {
  try {
    const posthog = getClient();
    if (!posthog) {
      return;
    }

    const context = getAnalyticsContext();
    const allProperties: EventProperties = { ...properties, app: ANALYTICS_APP };
    if (context) {
      allProperties.$current_url = context.page;
    }

    let distinctId: string;
    if (context?.browserId && !useSharedId) {
      distinctId = context.browserId;
    } else {
      distinctId = sharedId();
      // Many people share this id, so PostHog must not make a person out of it.
      allProperties.$process_person_profile = false;
    }

    posthog.capture({ distinctId, event, properties: scrubDeep(allProperties) });
  } catch (error) {
    log.warn({ err: error }, "analytics event not sent");
  }
}

// Sends the events that are still waiting, for at most timeoutMs. Call it before the process ends.
// Never throws, so the rest of the shutdown goes on.
export async function shutdownPosthog(timeoutMs = 2_000): Promise<void> {
  try {
    await client?.shutdown(timeoutMs);
  } catch (error) {
    log.warn({ err: error }, "PostHog not shut down");
  }
}

export function logPosthogStatus(): void {
  const config = getPosthogConfig();
  if (config) {
    log.info({ host: config.apiHost }, "PostHog is on");
    return;
  }

  const apiKey = process.env.PUBLIC_POSTHOG_API_KEY;
  if (!apiKey) {
    log.info({ reason: "no PUBLIC_POSTHOG_API_KEY" }, "PostHog is off");
    return;
  }

  if (!apiKey.startsWith("phc_")) {
    log.warn({ reason: "PUBLIC_POSTHOG_API_KEY is not a phc_ key" }, "PostHog is off");
    return;
  }

  log.info({ reason: "no PUBLIC_POSTHOG_API_HOST" }, "PostHog is off");
}
