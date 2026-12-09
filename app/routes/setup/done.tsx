import { useLoaderData } from "react-router";

import { requireRole } from "~/adapters/session/session";
import { AppShell } from "~/components/shared/AppShell";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { ResultBanner } from "~/components/shared/ResultBanner";
import { SidebarPage } from "~/components/shared/SidebarPage";
import { OVERVIEW_PATH } from "~/lib/web/paths";
import { setupBreadcrumbs } from "~/routes/settings/breadcrumbs";

// The end of the setup (Einrichtung).
export async function loader({ request }: { request: Request }) {
  return { user: await requireRole(request, "richter") };
}

export default function SetupDone() {
  const { user } = useLoaderData<typeof loader>();
  return (
    <AppShell user={user} breadcrumbs={setupBreadcrumbs}>
      <SidebarPage current="overview" user={user}>
        <ResultBanner
          inline
          type="success"
          title="Einrichtung abgeschlossen."
          message="Ihre Angaben können Sie in den Einstellungen ändern."
          actions={<KernLinkButton to={OVERVIEW_PATH}>Zur Übersicht</KernLinkButton>}
        />
      </SidebarPage>
    </AppShell>
  );
}
