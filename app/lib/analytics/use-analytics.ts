import { useEffect } from "react";

import type { PosthogConfig } from "./config.ts";
import { startPosthog, stopPosthog } from "./posthog-browser.ts";

// Runs PostHog while there is consent, and stops it when consent is withdrawn. Does nothing without
// a configuration. Consent is undefined until the person answers the banner.
export function usePosthog(config: PosthogConfig | null, consent: boolean | undefined): void {
  const apiKey = config?.apiKey;
  const apiHost = config?.apiHost;

  useEffect(() => {
    if (!apiKey || !apiHost) return;
    if (!consent) {
      stopPosthog();
      return;
    }
    // An ad blocker or a chunk that fails to load must never break the page.
    startPosthog({ apiKey, apiHost }).catch(() => {});
  }, [apiKey, apiHost, consent]);
}
