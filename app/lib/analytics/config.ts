// What PostHog needs to start. The project API key (phc_…) is public by design: it can only send
// events. Never put a personal API key (phx_…) here.
export type PosthogConfig = {
  apiKey: string;
  apiHost: string;
};

// Null switches PostHog off completely, which is the normal state for local development and
// tests. Every part of the PostHog integration needs to check this and do nothing on null.
export function getPosthogConfig(): PosthogConfig | null {
  const apiKey = process.env.POSTHOG_API_KEY;
  const apiHost = process.env.POSTHOG_API_HOST;

  if (!apiKey?.startsWith("phc_")) {
    return null;
  }

  if (!apiHost) {
    return null;
  }

  return { apiKey, apiHost };
}
