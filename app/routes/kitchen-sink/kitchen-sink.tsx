import { Link, useLoaderData } from "react-router";

import { AppShell } from "~/components/shared/AppShell";
import { DefaultPage } from "~/components/shared/DefaultPage";
import { KernBadge, type KernBadgeType } from "~/components/shared/kern/KernBadge";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLink } from "~/components/shared/kern/KernLink";
import { KernStack } from "~/components/shared/kern/KernStack";
import {
  KernCell,
  KernColumn,
  KernRow,
  KernRowHeader,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "~/components/shared/kern/KernTable";
import { kitchenSinkEmailPath, kitchenSinkPdfPath, kitchenSinkStatePath } from "~/lib/web/paths";

import { kitchenSinkEmailEntries } from "./email-entries.server";
import { summarizeEmailEntry } from "./email-entry";
import { kitchenSinkEntries } from "./entries";
import { type DesignStatus, figmaNode } from "./entry";
import { notBuiltScreens } from "./not-built";
import { kitchenSinkPdfEntries } from "./pdf-entries.server";
import { summarizePdfEntry } from "./pdf-entry";

import "./kitchen-sink.css";

// The kitchen sink is for comparing pages with Figma, so the real banner stays out of the way. The
// banner has an entry of its own.
export const handle = { hideCookieBanner: true };

// The e-mails and PDFs render on the server only, so the page gets their titles, subjects and
// statuses here.
export function loader() {
  return {
    emails: kitchenSinkEmailEntries.map(summarizeEmailEntry),
    pdfs: kitchenSinkPdfEntries.map(summarizePdfEntry),
  };
}

const statusBadges: Record<DesignStatus["kind"], { type: KernBadgeType; text: string }> = {
  designed: { type: "success", text: "Wie im Design" },
  "needs-design": { type: "warning", text: "Design fehlt" },
  differs: { type: "info", text: "Weicht bewusst ab" },
};

function Status({ status }: Readonly<{ status: DesignStatus }>) {
  const badge = statusBadges[status.kind];
  return (
    <KernStack gap="xs" align="start">
      <KernBadge type={badge.type}>{badge.text}</KernBadge>
      {status.kind !== "designed" && status.reason && (
        <KernBody size="small" className="kern-m-none">
          {status.reason}
        </KernBody>
      )}
    </KernStack>
  );
}

type StateRow = {
  id: string;
  title: string;
  // A line under the title, such as the subject of an e-mail.
  detail?: string;
  link: { to: string; reloadDocument?: boolean };
  status: DesignStatus;
  figma?: string;
};

// The states of a page or the variants of an e-mail, with their design status and Figma node.
function StatesTable({ caption, rows }: Readonly<{ caption: string; rows: StateRow[] }>) {
  return (
    <div className="kitchen-sink__table-scroll">
      <KernTable caption={caption} hideCaption className="kern-w-full">
        <KernTableHead>
          <KernRow>
            <KernColumn>Zustand</KernColumn>
            <KernColumn>Status</KernColumn>
            <KernColumn>Figma</KernColumn>
          </KernRow>
        </KernTableHead>
        <KernTableBody>
          {rows.map((row) => (
            <KernRow key={row.id}>
              <KernRowHeader>
                <KernLink as={Link} {...row.link}>
                  {row.title}
                </KernLink>
                {row.detail && (
                  <KernBody size="small" className="kern-m-none">
                    {row.detail}
                  </KernBody>
                )}
              </KernRowHeader>
              <KernCell>
                <Status status={row.status} />
              </KernCell>
              <KernCell>
                {row.figma ? (
                  <KernLink href={row.figma} target="_blank" rel="noreferrer">
                    In Figma öffnen
                    <span className="kern-sr-only">{` (${row.title}, öffnet in neuem Fenster)`}</span>
                  </KernLink>
                ) : (
                  "Noch kein Design"
                )}
              </KernCell>
            </KernRow>
          ))}
        </KernTableBody>
      </KernTable>
    </div>
  );
}

export default function KitchenSink() {
  const { emails, pdfs } = useLoaderData<typeof loader>();
  return (
    <AppShell breadcrumbs={[{ label: "Kitchen Sink" }]}>
      <DefaultPage width="wide">
        <KernStack gap="xl" className="kitchen-sink">
          <KernStack gap="sm">
            <KernHeading size="x-large" level={1}>
              Kitchen Sink
            </KernHeading>
            <KernBody size="large" className="kern-m-none">
              Jede Seite in ihren Zuständen, mit Beispieldaten, zum Vergleich mit Figma. Links und
              Formulare mit eigenem Ziel führen in die echte Anwendung.
            </KernBody>
          </KernStack>

          {kitchenSinkEntries.map((entry) => (
            <KernStack as="section" gap="sm" key={entry.id} aria-labelledby={`seite-${entry.id}`}>
              <KernHeading size="large" level={2} id={`seite-${entry.id}`}>
                {entry.title}
              </KernHeading>
              <KernBody className="kern-m-none">
                <code>{entry.path}</code>
              </KernBody>
              <StatesTable
                caption={`Zustände: ${entry.title}`}
                rows={Object.entries(entry.states).map(([stateId, state]) => ({
                  id: stateId,
                  title: state.title,
                  link: {
                    to: `${kitchenSinkStatePath(entry.id, stateId)}${state.fragment ? `#${state.fragment}` : ""}`,
                  },
                  status: state.status,
                  figma: figmaNode(entry, stateId),
                }))}
              />
            </KernStack>
          ))}

          {emails.map((email) => (
            <KernStack as="section" gap="sm" key={email.id} aria-labelledby={`e-mail-${email.id}`}>
              <KernHeading size="large" level={2} id={`e-mail-${email.id}`}>
                {email.title}
              </KernHeading>
              <KernBody className="kern-m-none">{email.sentWhen}</KernBody>
              <StatesTable
                caption={`Varianten: ${email.title}`}
                rows={email.states.map((state) => ({
                  id: state.id,
                  title: state.title,
                  detail: `Betreff: ${state.subject}`,
                  // The preview is a resource route with a document of its own.
                  link: { to: kitchenSinkEmailPath(email.id, state.id), reloadDocument: true },
                  status: state.status,
                  figma: state.figma,
                }))}
              />
            </KernStack>
          ))}

          {pdfs.map((pdf) => (
            <KernStack as="section" gap="sm" key={pdf.id} aria-labelledby={`pdf-${pdf.id}`}>
              <KernHeading size="large" level={2} id={`pdf-${pdf.id}`}>
                {pdf.title}
              </KernHeading>
              <KernBody className="kern-m-none">{pdf.madeWhen}</KernBody>
              <StatesTable
                caption={`Varianten: ${pdf.title}`}
                rows={pdf.states.map((state) => ({
                  id: state.id,
                  title: state.title,
                  // The preview is a PDF, not a page of the app.
                  link: { to: kitchenSinkPdfPath(pdf.id, state.id), reloadDocument: true },
                  status: state.status,
                  figma: state.figma,
                }))}
              />
            </KernStack>
          ))}

          <KernStack as="section" gap="sm" aria-labelledby="nicht-umgesetzt">
            <KernHeading size="large" level={2} id="nicht-umgesetzt">
              In Figma, noch nicht umgesetzt
            </KernHeading>
            {notBuiltScreens.length === 0 ? (
              <KernBody className="kern-m-none">Alle Entwürfe sind umgesetzt.</KernBody>
            ) : (
              <div className="kitchen-sink__table-scroll">
                <KernTable
                  caption="In Figma, noch nicht umgesetzt"
                  hideCaption
                  className="kern-w-full"
                >
                  <KernTableHead>
                    <KernRow>
                      <KernColumn>Entwurf</KernColumn>
                      <KernColumn>Wofür</KernColumn>
                      <KernColumn>Figma</KernColumn>
                    </KernRow>
                  </KernTableHead>
                  <KernTableBody>
                    {notBuiltScreens.map((screen) => (
                      <KernRow key={screen.figma}>
                        <KernRowHeader>{screen.title}</KernRowHeader>
                        <KernCell>{screen.description}</KernCell>
                        <KernCell>
                          <KernLink href={screen.figma} target="_blank" rel="noreferrer">
                            In Figma öffnen
                            <span className="kern-sr-only">
                              {` (${screen.title}, öffnet in neuem Fenster)`}
                            </span>
                          </KernLink>
                        </KernCell>
                      </KernRow>
                    ))}
                  </KernTableBody>
                </KernTable>
              </div>
            )}
          </KernStack>
        </KernStack>
      </DefaultPage>
    </AppShell>
  );
}
