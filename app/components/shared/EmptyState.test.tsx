import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EmptyState } from "./EmptyState";

describe("EmptyState", () => {
  it("says that there are no entries, without a table", () => {
    render(<EmptyState>Sie haben keine Domains hinzugefügt.</EmptyState>);

    expect(screen.getByText("Sie haben keine Domains hinzugefügt.")).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("offers a way on, if given", () => {
    render(
      <EmptyState action={<a href="/filter">Filter anpassen</a>}>Nichts gefunden.</EmptyState>,
    );

    expect(screen.getByRole("link", { name: "Filter anpassen" })).toBeVisible();
  });
});
