import { data, Link, redirect, useActionData, useLoaderData } from "react-router";
import { z } from "zod";

import { getSessionUser } from "~/adapters/session/session";
import { A2JInlineNotice } from "~/components/shared/a2j/A2JInlineNotice";
import { AppShell } from "~/components/shared/AppShell";
import { PageSection } from "~/components/shared/DefaultPage";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLink } from "~/components/shared/kern/KernLink";
import { KernStack } from "~/components/shared/kern/KernStack";
import { LoginForm } from "~/components/shared/LoginForm";
import { Step } from "~/components/shared/NextSteps";
import { getAuth, RATE_LIMITED_ERROR } from "~/lib/auth/auth.server";
import { ANONYMOUS_ACTOR, log, logAudit } from "~/lib/infra/logging";
import { AUTH_BASE_PATH, BASE_PATH } from "~/lib/web/base-path";
import { OVERVIEW_PATH } from "~/lib/web/paths";

import "./welcome.css";

// Shown when an IP address reached a rate limit of the sign-in (ADR 16).
const TOO_MANY_REQUESTS =
  "Es wurden zu viele Anfragen gestellt. Bitte versuchen Sie es in einigen Minuten erneut.";

export async function loader({ request }: { request: Request }) {
  const user = await getSessionUser(request);
  const error = new URL(request.url).searchParams.get("error");
  // routes/auth.ts sends a magic link that was clicked too often from one address here.
  if (error === RATE_LIMITED_ERROR) return { user, invalidLink: false, tooManyRequests: true };
  return { user, invalidLink: error !== null, tooManyRequests: false };
}

export async function action({ request }: { request: Request }) {
  const formData = await request.formData();
  if (formData.get("intent") === "logout") {
    const response = await getAuth().handler(
      new Request(new URL(`${AUTH_BASE_PATH}/sign-out`, request.url), {
        method: "POST",
        headers: request.headers,
      }),
    );
    if (!response.ok) return response;
    const headers = new Headers();
    for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
    return redirect("/", { headers });
  }
  const submitted = String(formData.get("email") ?? "");
  const result = z.string().trim().toLowerCase().pipe(z.email()).safeParse(submitted);
  if (!result.success) return data({ invalidEmail: true, email: submitted }, { status: 400 });
  // Better Auth decides whether a mail goes out (auth.server.ts), and the answer is the same
  // either way, so nobody can find out here which addresses may sign in.
  const headers = new Headers(request.headers);
  headers.set("Content-Type", "application/json");
  headers.delete("Content-Length");
  const response = await getAuth().handler(
    new Request(new URL(`${AUTH_BASE_PATH}/sign-in/magic-link`, request.url), {
      method: "POST",
      headers,
      body: JSON.stringify({
        email: result.data,
        callbackURL: `${BASE_PATH}/overview`,
        errorCallbackURL: `${BASE_PATH}/`,
      }),
    }),
  );
  if (response.status === 429) {
    logAudit("auth.magic-link-throttled", { actorId: ANONYMOUS_ACTOR, limit: "ip" });
    return data({ error: TOO_MANY_REQUESTS, email: submitted }, { status: 429 });
  }
  if (!response.ok) {
    log.error({ status: response.status }, "magic-link request failed");
    return data(
      {
        error: "Die Anmeldung ist derzeit nicht möglich. Bitte versuchen Sie es später erneut.",
        email: submitted,
      },
      { status: response.status },
    );
  }
  return data({ sent: true, email: submitted });
}

const steps = [
  "Das Gericht erstellt die Terminanfrage",
  "Verfahrensbeteiligte teilen ihre Verfügbarkeiten",
  "Das Gericht wählt einen passenden Termin aus",
  "Die Servicestelle verschickt die Ladung",
];

const CONTACT_EMAIL = "a2j-jts@digitalservice.bund.de";

export default function Welcome() {
  const { user, invalidLink, tooManyRequests } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  return (
    <AppShell className="welcome" user={user ?? undefined} showLanguageLinks breadcrumbs={[]}>
      <section className="welcome__hero">
        <PageSection>
          <KernStack gap="xl" className="welcome__hero-content">
            <KernStack>
              <KernHeading className="kern-m-none" size="x-large" level={1}>
                Verhandlungstermin-Finder
              </KernHeading>
              <KernBody className="kern-m-none" size="large" bold>
                Der Verhandlungstermin-Finder vereinfacht die Terminkoordination zwischen Gericht
                und Verfahrensbeteiligten
              </KernBody>
            </KernStack>
            {user ? (
              <div>
                <KernLink as={Link} to={OVERVIEW_PATH}>
                  <KernIcon name="arrow-forward" />
                  Zum Verhandlungstermin-Finder
                </KernLink>
              </div>
            ) : (
              <>
                {invalidLink && (
                  <KernAlert
                    type="warning"
                    title="Ihr Anmelde-Link ist abgelaufen."
                    message="Fordern Sie einen neuen Anmelde-Link an. Ihr Anmelde-Link ist nur 5 Minuten gültig und kann nur einmal verwendet werden."
                  />
                )}
                {tooManyRequests && !result && (
                  <KernAlert
                    type="error"
                    title="Anmeldung nicht möglich"
                    message={TOO_MANY_REQUESTS}
                  />
                )}
                {result && "error" in result && (
                  <KernAlert type="error" title="Anmeldung nicht möglich" message={result.error} />
                )}
                <LoginForm
                  submitLabel={invalidLink ? "Anmelde-Link anfordern" : undefined}
                  email={result?.email}
                  sent={result !== undefined && "sent" in result}
                  sentNote={
                    <>
                      Während der Pilotierung können nur ausgewählte Gerichte den Onlinedienst
                      nutzen. Melden Sie sich bei Interesse unter:{" "}
                      <a className="kern-link" href={`mailto:${CONTACT_EMAIL}`}>
                        {CONTACT_EMAIL}
                      </a>
                    </>
                  }
                  error={
                    result && "invalidEmail" in result
                      ? "Bitte geben Sie eine gültige E‑Mail-Adresse ein."
                      : undefined
                  }
                />
              </>
            )}
          </KernStack>
        </PageSection>
      </section>

      <section className="welcome__pilot">
        <PageSection>
          <details className="kern-details">
            <summary className="kern-details__header welcome__pilot-summary">
              Der Onlinedienst befindet sich in der Erprobung (Pilotprojekt)
            </summary>
            <div className="welcome__pilot-content kern-pt-sm">
              <KernBody>
                Mit diesem Projekt wird ein Onlinedienst für die Terminabstimmung zwischen Gerichten
                und Verfahrensbeteiligten erprobt. Die Erstellung einer Terminanfrage ist noch nicht
                für alle Gerichte möglich. Verfahrensbeteiligte können den Onlinedienst aktuell nur
                auf Einladung nutzen.
              </KernBody>
            </div>
          </details>
        </PageSection>
      </section>

      <section className="welcome__flow" aria-labelledby="welcome-ablauf">
        <PageSection>
          <KernHeading size="large" level={2} id="welcome-ablauf">
            Der Ablauf
          </KernHeading>
          <KernStack as="ol" className="next-steps__list welcome__steps">
            {steps.map((label) => (
              <Step key={label} title={label} level={null} />
            ))}
          </KernStack>
        </PageSection>
      </section>

      <section className="welcome__participation">
        <PageSection>
          <A2JInlineNotice
            type="information"
            title="Gestalten Sie die digitalen Angebote der Justiz mit"
            headingLevel={2}
            link={{
              href: "https://service.justiz.de/feedback",
              label: "Jetzt für die Teilnahme anmelden",
            }}
          >
            Wir wollen digitale Justiz-Angebote entwickeln, die für alle Menschen gut funktionieren.
            Ihre Hilfe ist dabei sehr wichtig. In kurzen Online-Gesprächen können Sie Ihre
            Erfahrungen mit uns teilen und neue Services testen.
          </A2JInlineNotice>
        </PageSection>
      </section>
    </AppShell>
  );
}
