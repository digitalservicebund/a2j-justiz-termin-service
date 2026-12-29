import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";

import { sentryOnError, startSentryInBrowser } from "~/lib/infra/sentry.client";

// React Router's default entry, with Sentry started first (ADR 18).
startSentryInBrowser();

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter onError={sentryOnError} />
    </StrictMode>,
  );
});
