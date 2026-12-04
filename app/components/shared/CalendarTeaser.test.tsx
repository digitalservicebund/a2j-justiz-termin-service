import { render, screen, within } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { CALENDAR_TEASER_ID, CalendarTeaser } from "./CalendarTeaser";

type Props = Parameters<typeof CalendarTeaser>[0];

function renderTeaser(props: Omit<Props, "downloadPath">, entry = "/seite") {
  const Stub = createRoutesStub([
    {
      path: "/seite",
      Component: () => <CalendarTeaser downloadPath="/datei.ics" {...props} />,
    },
  ]);
  render(<Stub initialEntries={[entry]} />);
}

const JUDGE_OPEN =
  "Wählen Sie „Kalender abonnieren“, um vorgeschlagene Zeitfenster und Termine automatisch in Ihrem Kalender zu aktualisieren. Oder wählen Sie „Termindatei herunterladen“. Wenn Sie die Datei öffnen, speichern Sie die Zeitfenster und Termine einmalig in Ihrem Kalender. Änderungen werden nicht automatisch aktualisiert.";
const JUDGE_SELECTED =
  "Wählen Sie „Kalender abonnieren“, um Ihre Termine automatisch in Ihrem Kalender zu aktualisieren. Oder wählen Sie „Termindatei herunterladen“. Wenn Sie die Datei öffnen, speichern Sie den Termin einmalig in Ihrem Kalender. Änderungen werden nicht automatisch aktualisiert.";
const GUEST_OPEN =
  "Wenn Sie die Datei öffnen, speichern Sie die Zeitfenster und Termine einmalig in Ihrem Kalender. Änderungen werden nicht automatisch aktualisiert.";
const GUEST_SELECTED =
  "Wenn Sie die Datei öffnen, speichern Sie den Termin einmalig in Ihrem Kalender. Änderungen werden nicht automatisch aktualisiert.";

describe("CalendarTeaser", () => {
  it.each([
    { audience: "judge", dateSelected: false, heading: "Terminblocker", text: JUDGE_OPEN },
    { audience: "judge", dateSelected: true, heading: "Termin", text: JUDGE_SELECTED },
    { audience: "guest", dateSelected: false, heading: "Terminblocker", text: GUEST_OPEN },
    { audience: "guest", dateSelected: true, heading: "Termin", text: GUEST_SELECTED },
  ] as const)(
    "tells the $audience how to save it (date selected: $dateSelected)",
    async ({ audience, dateSelected, heading, text }) => {
      renderTeaser({ audience, dateSelected, variant: "prominent" });

      expect(
        await screen.findByRole("heading", {
          level: 4,
          name: `${heading} im Kalender speichern - Optional`,
        }),
      ).toBeVisible();
      expect(screen.getByText(text)).toBeVisible();
    },
  );

  it("does not speak of proposed time windows once the Termin is chosen", async () => {
    renderTeaser({ audience: "judge", dateSelected: true, variant: "prominent" });

    await screen.findByRole("heading", { level: 4 });
    expect(screen.queryByText(/Zeitfenster/)).toBeNull();
  });

  it("lets the judge subscribe to the calendar or download the file", async () => {
    renderTeaser({ audience: "judge", dateSelected: false, variant: "prominent" });

    expect(await screen.findByRole("link", { name: "Kalender abonnieren" })).toHaveAttribute(
      "href",
      "/kalender-abonnieren",
    );
    const download = screen.getByRole("link", { name: "Termindatei herunterladen" });
    expect(download).toHaveAttribute("href", "/datei.ics");
    expect(download).toHaveAttribute("download");
  });

  it("only offers the download to a guest, who has no calendar to subscribe to", async () => {
    renderTeaser({ audience: "guest", dateSelected: false, variant: "prominent" });

    expect(await screen.findByRole("link", { name: "Termindatei herunterladen" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Kalender abonnieren" })).toBeNull();
  });

  it("takes the heading level of its place in the page", async () => {
    renderTeaser({ audience: "guest", dateSelected: false, variant: "prominent", level: 3 });

    expect(await screen.findByRole("heading", { level: 3 })).toBeVisible();
  });

  it("folds away on a detail page, closed and without „Optional“", async () => {
    renderTeaser({ audience: "judge", dateSelected: false, variant: "accordion" });

    const heading = await screen.findByRole("heading", {
      level: 2,
      name: "Terminblocker im Kalender speichern",
    });
    const details = heading.closest("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText(JUDGE_OPEN)).not.toBeVisible();
    expect(
      within(details).getByRole("link", { hidden: true, name: "Kalender abonnieren" }),
    ).not.toBeVisible();
  });

  it("opens when the address points to it", async () => {
    renderTeaser(
      { audience: "judge", dateSelected: true, variant: "accordion" },
      `/seite#${CALENDAR_TEASER_ID}`,
    );

    const heading = await screen.findByRole("heading", {
      level: 2,
      name: "Termin im Kalender speichern",
    });
    expect(heading.closest("details")).toHaveAttribute("open");
    expect(screen.getByText(JUDGE_SELECTED)).toBeVisible();
  });
});
