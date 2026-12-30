import { useActionData, useLoaderData } from "react-router";

import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernStack } from "~/components/shared/kern/KernStack";

import { codeAction, requirePage } from "./second-factor.server";
import { SecondFactorCodeForm } from "./SecondFactorCodeForm";

// The administration asks for a code from the authenticator app once per session (ADR 19).

export async function loader({ request }: { request: Request }) {
  const user = await requirePage(request, "code");
  return { user };
}

export async function action({ request }: { request: Request }) {
  return codeAction(request, "code");
}

export default function SecondFactor() {
  const { user } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  return (
    <AppShell user={user}>
      <FlowPage width="content" spacing="form">
        <KernStack gap="lg">
          <KernHeading size="large" level={1}>
            Bestätigen Sie Ihre Anmeldung
          </KernHeading>
          <KernBody className="kern-m-none">
            Die Administration ist zusätzlich geschützt. Geben Sie den Code ein, den Ihre
            Authenticator-App für den Verhandlungstermin-Finder anzeigt.
          </KernBody>
          <SecondFactorCodeForm error={result?.error} submitLabel="Bestätigen" />
          <KernBody className="kern-m-none" muted>
            Kein Zugriff auf Ihre App? Bitten Sie eine andere Person mit der Rolle Admin, Ihren
            zweiten Faktor zurückzusetzen. Danach richten Sie ihn neu ein.
          </KernBody>
        </KernStack>
      </FlowPage>
    </AppShell>
  );
}
