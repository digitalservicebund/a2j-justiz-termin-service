import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { courtGroups } from "~/core/domain/court/court";

import { filterCourtGroups } from "./CourtComboBox";
import { CourtSelect } from "./CourtSelect";

const field = (props: Partial<Parameters<typeof CourtSelect>[0]> = {}) => (
  <CourtSelect
    id="court"
    name="courtCode"
    label="Gericht"
    groups={courtGroups}
    defaultValue={null}
    emptyLabel="Bitte auswählen"
    {...props}
  />
);

// The server renders the page; until it hydrates, the browser shows this markup.
function serverMarkup(props: Partial<Parameters<typeof CourtSelect>[0]> = {}) {
  const container = document.createElement("div");
  container.innerHTML = renderToString(field(props));
  return container;
}

function renderInForm(props: Partial<Parameters<typeof CourtSelect>[0]> = {}) {
  const submitted = vi.fn();
  render(
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submitted(new FormData(event.currentTarget).get("courtCode"));
      }}
    >
      {field(props)}
      <button type="submit">Speichern</button>
    </form>,
  );
  return submitted;
}

// The searchable list, once its code has loaded. Until then the native dropdown stands in for it.
async function combobox() {
  await vi.waitFor(() =>
    expect(screen.getByRole("combobox", { name: "Gericht" }).tagName).toBe("INPUT"),
  );
  return screen.getByRole("combobox", { name: "Gericht" });
}

describe("CourtSelect without JavaScript", () => {
  it("is a native dropdown grouped by Bundesland", () => {
    const container = serverMarkup({ defaultValue: "B2402" });

    const select = within(container).getByRole("combobox", { name: "Gericht" });
    expect(select.tagName).toBe("SELECT");
    expect(select).toHaveAttribute("name", "courtCode");
    expect(select).toHaveValue("B2402");
    const bayern = within(select).getByRole("group", { name: "Bayern" });
    expect(within(bayern).getByRole("option", { name: "Oberlandesgericht München" })).toHaveValue(
      "D2000",
    );
  });

  it("offers the empty option only with a label for it", () => {
    const empty = within(serverMarkup()).getByRole("combobox", { name: "Gericht" });
    expect(within(empty).getByRole("option", { name: "Bitte auswählen" })).toHaveValue("");

    const required = within(
      serverMarkup({ defaultValue: "B2402", emptyLabel: undefined }),
    ).getByRole("combobox", { name: "Gericht" });
    expect(within(required).queryByRole("option", { name: "Bitte auswählen" })).toBeNull();
    expect(required).toHaveValue("B2402");
  });

  it("links the hint and the error to the dropdown", () => {
    const container = serverMarkup({ hint: "Pflichtfeld.", error: "Wählen Sie ein Gericht aus." });

    const select = within(container).getByRole("combobox", { name: "Gericht" });
    expect(select).toHaveAttribute("aria-invalid", "true");
    expect(select).toHaveAttribute("aria-describedby", "court-hint court-error");
  });
});

// Rendering the list of about 1,600 courts in jsdom is slow, so these tests get more time.
describe("CourtSelect with JavaScript", { timeout: 15_000 }, () => {
  it("is a combobox that shows the name of the picked court", async () => {
    renderInForm({ defaultValue: "B2402" });

    const input = await combobox();
    expect(input).toHaveValue("Amtsgericht Biberach an der Riß");
  });

  it("filters the courts by name, keeps the Bundesland groups and submits the code", async () => {
    const submitted = renderInForm();
    const user = userEvent.setup();

    await user.click(await combobox());
    // Pasted, as typing letter by letter re-renders the list of about 1,600 courts each time.
    await user.paste("Oberlandesgericht Mün");
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByRole("group", { name: "Bayern" })).toBeInTheDocument();
    await user.click(within(listbox).getByRole("option", { name: "Oberlandesgericht München" }));
    await user.click(screen.getByRole("button", { name: "Speichern" }));

    expect(submitted).toHaveBeenCalledWith("D2000");
  });

  it("finds a court by its code", async () => {
    renderInForm();
    const user = userEvent.setup();

    await user.click(await combobox());
    // Pasted, as typing letter by letter re-renders the list of about 1,600 courts each time.
    await user.paste("B2402");

    const listbox = await screen.findByRole("listbox");
    expect(
      within(listbox)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Amtsgericht Biberach an der Riß"]);
  });

  it("says so in German when no court matches", async () => {
    renderInForm();
    const user = userEvent.setup();

    await user.click(await combobox());
    // Pasted, as typing letter by letter re-renders the list of about 1,600 courts each time.
    await user.paste("gibt es nicht");

    expect(await screen.findByText("Kein Gericht gefunden.")).toBeInTheDocument();
  });

  it("submits nothing until a court is picked", async () => {
    const submitted = renderInForm();
    await combobox();

    await userEvent.setup().click(screen.getByRole("button", { name: "Speichern" }));

    expect(submitted).toHaveBeenCalledWith("");
  });

  it("keeps the court when its text is deleted", async () => {
    const submitted = renderInForm({ defaultValue: "B2402", emptyLabel: undefined });
    const user = userEvent.setup();

    const input = await combobox();
    await user.clear(input);
    await user.tab();
    await user.click(screen.getByRole("button", { name: "Speichern" }));

    expect(submitted).toHaveBeenCalledWith("B2402");
    expect(input).toHaveValue("Amtsgericht Biberach an der Riß");
  });

  it("keeps the court of a rejected submit and links the error", async () => {
    renderInForm({ defaultValue: "D2000", error: "Wählen Sie ein Gericht aus der Liste aus." });

    const input = await combobox();
    expect(input).toHaveValue("Oberlandesgericht München");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(
      expect.stringContaining("Wählen Sie ein Gericht aus der Liste aus."),
    );
  });
});

describe("filterCourtGroups", () => {
  const groups = [
    { label: "Land X", courts: [{ code: "X1", name: "Court X" }] },
    { label: "Land Y", courts: [{ code: "Y1", name: "Court Y" }] },
  ];

  it("keeps every group for an empty query", () => {
    expect(filterCourtGroups(groups, "  ")).toBe(groups);
  });

  it("matches the name anywhere and the code at its start, ignoring case", () => {
    expect(filterCourtGroups(groups, "court y")).toEqual([groups[1]]);
    expect(filterCourtGroups(groups, "x1")).toEqual([groups[0]]);
    expect(filterCourtGroups(groups, "1")).toEqual([]);
  });
});
