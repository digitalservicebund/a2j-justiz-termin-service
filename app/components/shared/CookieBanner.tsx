import { useLayoutEffect, useRef } from "react";
import { Link, useFetcher, useLocation } from "react-router";

import { COOKIE_SETTINGS_PATH } from "~/lib/web/paths";
import { useHydrated } from "~/lib/web/use-hydrated";

import { KernAlert } from "./kern/KernAlert";
import { KernBody } from "./kern/KernBody";
import { KernButton } from "./kern/KernButton";
import { KernCluster } from "./kern/KernCluster";
import { KernHeading } from "./kern/KernHeading";
import { KernStack } from "./kern/KernStack";

// Asks for consent until the person answers, here or on the cookie settings page. It is shown with
// or without PostHog: the answer only sets a cookie, and nothing goes to PostHog unless it is
// configured. Without JavaScript it is a plain form, and the settings page sends the person back to
// where they were. With JavaScript the fetcher sends the answer, and React Router reloads the root
// loader, which hides the banner. If that fails, the banner says so and the page stays as it is.
// `error` shows that message from the start, for the kitchen sink.
export function CookieBanner({ error: initialError }: Readonly<{ error?: string }>) {
  const fetcher = useFetcher<{ error?: string }>();
  // Gone while sending, so that screen readers announce the message again after another failure.
  const error = fetcher.state === "idle" ? (fetcher.data?.error ?? initialError) : undefined;
  const hydrated = useHydrated();
  const { pathname, search } = useLocation();
  const section = useRef<HTMLElement>(null);

  // With JavaScript the banner disappears under the button that was just pressed. Focus then goes
  // to the content of the page instead of the start of the document, so that keyboard and screen
  // reader users keep their place. The cleanup of a layout effect runs while the banner is still in
  // the document, so it can tell whether the focus was in it.
  useLayoutEffect(() => {
    const banner = section.current;
    return () => {
      if (banner?.contains(document.activeElement)) {
        document.querySelector<HTMLElement>("main")?.focus();
      }
    };
  }, []);

  return (
    <section
      ref={section}
      className="kern-container kern-py-lg"
      aria-labelledby="cookie-banner-title"
    >
      <fetcher.Form method="post" action={COOKIE_SETTINGS_PATH}>
        <KernStack gap="md">
          <div>
            <KernHeading size="medium" level={2} id="cookie-banner-title">
              Dürfen wir Ihre Nutzung analysieren?
            </KernHeading>
            <KernBody>
              Mit Ihrer Zustimmung erfassen wir, wie Sie diesen Service nutzen, um ihn zu
              verbessern. Sie können Ihre Entscheidung jederzeit in den{" "}
              {/* prefetch: loads the settings route's code, which sends the answer, together with the
              page. Loading it on click would reload the page if the connection is gone by then. */}
              <Link className="kern-link" to={COOKIE_SETTINGS_PATH} prefetch="render">
                Cookie-Einstellungen
              </Link>{" "}
              ändern.
            </KernBody>
          </div>
          {error && <KernAlert type="error" title={error} />}
          <input type="hidden" name="returnTo" value={`${pathname}${search}`} />
          {hydrated && <input type="hidden" name="js" value="1" />}
          <KernCluster gap="md">
            <KernButton type="submit" name="consent" value="false" style="secondary">
              Ablehnen
            </KernButton>
            <KernButton type="submit" name="consent" value="true" style="secondary">
              Zustimmen
            </KernButton>
          </KernCluster>
        </KernStack>
      </fetcher.Form>
    </section>
  );
}
