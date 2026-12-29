import QRCode from "qrcode";
import { useActionData, useLoaderData } from "react-router";

import { enrolmentUri } from "~/adapters/session/second-factor.server";
import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernStack } from "~/components/shared/kern/KernStack";
import { getDb } from "~/database/database";

import { codeAction, requirePage } from "./second-factor.server";
import { SecondFactorCodeForm } from "./SecondFactorCodeForm";

import "./second-factor.css";

// An administrator without a second factor sets one up here before the administration opens
// (ADR 19): they scan the QR code with an authenticator app and confirm it with its first code.

// The secret of the URI in groups of four, for typing it into an app that cannot scan.
export function readableSecret(uri: string): string {
  const secret = new URL(uri).searchParams.get("secret") ?? "";
  return secret.match(/.{1,4}/g)?.join(" ") ?? "";
}

export async function loader({ request }: { request: Request }) {
  const user = await requirePage(request, "setup");
  const uri = await enrolmentUri(getDb(), request, user.id);
  // A PNG in a data URL: the content security policy allows data: for images.
  const qrCode = await QRCode.toDataURL(uri, { margin: 1, width: 200 });
  return { user, qrCode, secret: readableSecret(uri) };
}

export async function action({ request }: { request: Request }) {
  return codeAction(request, "setup");
}

export default function SecondFactorSetup() {
  const { user, qrCode, secret } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  return (
    <AppShell user={user}>
      <FlowPage width="content" spacing="form">
        <KernStack gap="lg">
          <KernHeading size="large" level={1}>
            Richten Sie einen zweiten Faktor ein
          </KernHeading>
          <KernBody className="kern-m-none">
            Die Administration ist zusätzlich geschützt: Nach der Anmeldung geben Sie einmal einen
            Code aus einer Authenticator-App ein. Sie richten die App jetzt einmalig ein.
          </KernBody>
          <ol className="kern-list kern-list--number second-factor__steps">
            <li>Öffnen Sie eine Authenticator-App auf Ihrem Smartphone oder Computer.</li>
            <li>
              Scannen Sie diesen QR-Code mit der App.
              <img
                className="second-factor__qr"
                src={qrCode}
                width={200}
                height={200}
                alt="QR-Code für die Authenticator-App"
              />
              Scannen nicht möglich? Geben Sie in der App diesen Schlüssel ein:{" "}
              <code className="second-factor__secret">{secret}</code>
            </li>
            <li>Geben Sie den Code ein, den die App jetzt anzeigt.</li>
          </ol>
          <SecondFactorCodeForm error={result?.error} submitLabel="Einrichten" />
        </KernStack>
      </FlowPage>
    </AppShell>
  );
}
