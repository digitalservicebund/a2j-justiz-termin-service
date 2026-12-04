import { Link } from "react-router";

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
import { kitchenSinkStatePath } from "~/lib/web/paths";

import { kitchenSinkEntries } from "./entries";
import { type DesignStatus, figmaNode } from "./entry";
import { notBuiltScreens } from "./not-built";

import "./kitchen-sink.css";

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
      {status.kind === "differs" && (
        <KernBody size="small" className="kern-m-none">
          {status.reason}
        </KernBody>
      )}
    </KernStack>
  );
}

export default function KitchenSink() {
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
              <div className="kitchen-sink__table-scroll">
                <KernTable caption={`Zustände: ${entry.title}`} hideCaption className="kern-w-full">
                  <KernTableHead>
                    <KernRow>
                      <KernColumn>Zustand</KernColumn>
                      <KernColumn>Status</KernColumn>
                      <KernColumn>Figma</KernColumn>
                    </KernRow>
                  </KernTableHead>
                  <KernTableBody>
                    {Object.entries(entry.states).map(([stateId, state]) => {
                      const node = figmaNode(entry, stateId);
                      return (
                        <KernRow key={stateId}>
                          <KernRowHeader>
                            <KernLink
                              as={Link}
                              to={`${kitchenSinkStatePath(entry.id, stateId)}${state.fragment ? `#${state.fragment}` : ""}`}
                            >
                              {state.title}
                            </KernLink>
                          </KernRowHeader>
                          <KernCell>
                            <Status status={state.status} />
                          </KernCell>
                          <KernCell>
                            {node ? (
                              <KernLink href={node} target="_blank" rel="noreferrer">
                                In Figma öffnen
                                <span className="kern-sr-only">
                                  {` (${state.title}, öffnet in neuem Fenster)`}
                                </span>
                              </KernLink>
                            ) : (
                              "Noch kein Design"
                            )}
                          </KernCell>
                        </KernRow>
                      );
                    })}
                  </KernTableBody>
                </KernTable>
              </div>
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
