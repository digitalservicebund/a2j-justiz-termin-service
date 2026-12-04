import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KitchenSinkEmailEntry } from "./email-entry";
import type { KitchenSinkEntry } from "./entry";
import KitchenSink, { loader } from "./kitchen-sink";
import type { NotBuiltScreen } from "./not-built";

// The page is tested with entries of its own, so that it does not depend on the statuses of the real
// ones, which change whenever a page or its design does.
const mocks = vi.hoisted(() => {
  const node = "https://www.figma.com/design/file?node-id=";
  const entries: KitchenSinkEntry[] = [
    {
      id: "seite-a",
      title: "Seite A",
      path: "/seite-a",
      figma: `${node}1-1`,
      Component: () => null,
      states: {
        "wie-im-design": {
          title: "Wie entworfen",
          figma: `${node}1-2`,
          status: { kind: "designed" },
          loaderData: undefined,
        },
        abweichend: {
          title: "Abweichend",
          status: { kind: "differs", reason: "Button-Text „Weiter“ statt „Speichern“" },
          loaderData: undefined,
        },
      },
    },
    {
      id: "seite-b",
      title: "Seite B",
      path: "/seite-b",
      Component: () => null,
      states: {
        neu: { title: "Neu gebaut", status: { kind: "needs-design" }, loaderData: undefined },
      },
    },
  ];
  const emails: KitchenSinkEmailEntry[] = [
    {
      id: "mail-a",
      title: "E-Mail A",
      sentWhen: "Wenn etwas passiert",
      figma: `${node}2-1`,
      states: {
        entworfen: {
          title: "Wie entworfen",
          status: { kind: "differs", reason: "Ohne Rückmeldedatum" },
          render: () => ({ subject: "Betreff A", html: "", attachments: [] }),
        },
        vorlaeufig: {
          title: "Vorläufig",
          figma: `${node}2-2`,
          status: { kind: "needs-design", reason: "Wortlaut vorläufig" },
          render: () => ({ subject: "Betreff B", html: "", attachments: [] }),
        },
      },
    },
  ];
  return { node, entries, emails, notBuilt: [] as NotBuiltScreen[] };
});

vi.mock("./entries", () => ({ kitchenSinkEntries: mocks.entries }));
vi.mock("./email-entries.server", () => ({ kitchenSinkEmailEntries: mocks.emails }));
vi.mock("./not-built", () => ({
  get notBuiltScreens() {
    return mocks.notBuilt;
  },
}));

const figmaNode = (id: string) => `${mocks.node}${id}`;

async function renderPage() {
  const Stub = createRoutesStub([{ path: "/kitchen-sink", Component: KitchenSink, loader }]);
  render(<Stub initialEntries={["/kitchen-sink"]} />);
  await screen.findByRole("heading", { level: 1, name: "Kitchen Sink" });
}

function stateRow(page: string, state: string) {
  const section = screen.getByRole("region", { name: page });
  return within(section).getByRole("row", { name: new RegExp(`^${state}`) });
}

describe("kitchen sink", () => {
  beforeEach(() => {
    mocks.notBuilt = [];
  });

  it("links each state to its page in the kitchen sink", async () => {
    await renderPage();
    const row = stateRow("Seite A", "Abweichend");
    expect(within(row).getByRole("link", { name: "Abweichend" })).toHaveAttribute(
      "href",
      "/kitchen-sink/seite-a/abweichend",
    );
  });

  it("links a state to its own Figma node and marks it as designed", async () => {
    await renderPage();
    const row = stateRow("Seite A", "Wie entworfen");
    expect(within(row).getByRole("link", { name: /^In Figma öffnen/ })).toHaveAttribute(
      "href",
      figmaNode("1-2"),
    );
    expect(within(row).getByText("Wie im Design")).toBeVisible();
  });

  it("falls back to the page's Figma node and shows why a state differs", async () => {
    await renderPage();
    const row = stateRow("Seite A", "Abweichend");
    expect(within(row).getByRole("link", { name: /^In Figma öffnen/ })).toHaveAttribute(
      "href",
      figmaNode("1-1"),
    );
    expect(within(row).getByText("Weicht bewusst ab")).toBeVisible();
    expect(within(row).getByText("Button-Text „Weiter“ statt „Speichern“")).toBeVisible();
  });

  it("marks a state without a design", async () => {
    await renderPage();
    const row = stateRow("Seite B", "Neu gebaut");
    expect(within(row).getByText("Design fehlt")).toBeVisible();
    expect(within(row).getByText("Noch kein Design")).toBeVisible();
    expect(within(row).queryByRole("link", { name: /Figma/ })).not.toBeInTheDocument();
  });

  it("lists the screens that Figma designs but the app does not have", async () => {
    mocks.notBuilt = [
      { title: "Entwurf C", description: "Wofür Entwurf C da ist", figma: figmaNode("3-1") },
    ];
    await renderPage();
    const section = screen.getByRole("region", { name: "In Figma, noch nicht umgesetzt" });
    const row = within(section).getByRole("row", { name: /^Entwurf C/ });
    expect(within(row).getByText("Wofür Entwurf C da ist")).toBeVisible();
    expect(within(row).getByRole("link", { name: /^In Figma öffnen/ })).toHaveAttribute(
      "href",
      figmaNode("3-1"),
    );
  });

  it("says so when every design is built", async () => {
    await renderPage();
    const section = screen.getByRole("region", { name: "In Figma, noch nicht umgesetzt" });
    expect(within(section).getByText("Alle Entwürfe sind umgesetzt.")).toBeVisible();
  });

  describe("e-mails", () => {
    it("links each variant to its preview and names its subject", async () => {
      await renderPage();
      const row = stateRow("E-Mail A", "Wie entworfen");
      expect(within(row).getByRole("link", { name: "Wie entworfen" })).toHaveAttribute(
        "href",
        "/kitchen-sink/e-mail/mail-a/entworfen",
      );
      expect(within(row).getByText("Betreff: Betreff A")).toBeVisible();
      expect(screen.getByText("Wenn etwas passiert")).toBeVisible();
    });

    it("shows the status of each variant with its Figma node or the e-mail's", async () => {
      await renderPage();
      const designed = stateRow("E-Mail A", "Wie entworfen");
      expect(within(designed).getByText("Weicht bewusst ab")).toBeVisible();
      expect(within(designed).getByText("Ohne Rückmeldedatum")).toBeVisible();
      expect(within(designed).getByRole("link", { name: /^In Figma öffnen/ })).toHaveAttribute(
        "href",
        figmaNode("2-1"),
      );
      const provisional = stateRow("E-Mail A", "Vorläufig");
      expect(within(provisional).getByText("Design fehlt")).toBeVisible();
      expect(within(provisional).getByText("Wortlaut vorläufig")).toBeVisible();
      expect(within(provisional).getByRole("link", { name: /^In Figma öffnen/ })).toHaveAttribute(
        "href",
        figmaNode("2-2"),
      );
    });
  });
});
