import { useLoaderData } from "react-router";

import { CONSENT_NOT_SAVED } from "~/routes/cookies/cookie-settings";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";

import { AppShell } from "./AppShell";
import { CookieBanner } from "./CookieBanner";
import { DefaultPage } from "./DefaultPage";
import { KernHeading } from "./kern/KernHeading";

type BannerData = { error?: string };

// Not a route: the root shows the banner above every page until the person answers. Shown here
// above a page with only a heading, as it appears in the app.
function CookieBannerOnPage() {
  const { error } = useLoaderData<BannerData>();
  return (
    <>
      <CookieBanner error={error} />
      <AppShell>
        <DefaultPage>
          <KernHeading size="large" level={1}>
            Eine Seite der App
          </KernHeading>
        </DefaultPage>
      </AppShell>
    </>
  );
}

const status = { kind: "needs-design", reason: "Text mit dem Datenschutz abstimmen" } as const;

export const cookieBannerEntry = kitchenSinkEntry<{
  default: typeof CookieBannerOnPage;
  loader: () => BannerData;
}>({
  id: "cookie-banner",
  title: "Cookie-Banner",
  path: "/*",
  Component: CookieBannerOnPage,
  states: {
    "ohne-antwort": {
      title: "Ohne Antwort",
      status,
      loaderData: {},
    },
    fehler: {
      title: "Antwort nicht gespeichert",
      status,
      loaderData: { error: CONSENT_NOT_SAVED },
    },
  },
});
