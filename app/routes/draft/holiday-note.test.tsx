import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HolidayAlert, HolidayNote } from "./holiday-note";

describe("HolidayNote", () => {
  it("names a certain holiday", () => {
    render(<HolidayNote holiday={{ name: "Heilige Drei Könige", certain: true }} />);
    expect(screen.getByText("Feiertag: Heilige Drei Könige")).toBeVisible();
  });

  it("says when the holiday may not hold at the court", () => {
    render(<HolidayNote holiday={{ name: "Fronleichnam", certain: false }} />);
    expect(screen.getByText("Möglicherweise Feiertag: Fronleichnam")).toBeVisible();
  });
});

describe("HolidayAlert", () => {
  it("shows nothing without a holiday", () => {
    const { container } = render(<HolidayAlert holidays={[null, null]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("counts every slot on a holiday, certain or not", () => {
    render(
      <HolidayAlert
        holidays={[
          { name: "Neujahr", certain: true },
          null,
          { name: "Fronleichnam", certain: false },
        ]}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("2 Zeitfenster liegen auf einem Feiertag.");
  });

  it("says possibly when no holiday is certain", () => {
    render(<HolidayAlert holidays={[{ name: "Fronleichnam", certain: false }]} />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ein Zeitfenster liegt möglicherweise auf einem Feiertag.",
    );
  });
});
