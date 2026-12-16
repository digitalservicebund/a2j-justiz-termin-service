import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { courtGroups } from "~/core/domain/court/court";

import { CourtSelect } from "./CourtSelect";

const field = (props: Partial<Parameters<typeof CourtSelect>[0]> = {}) => (
  <CourtSelect
    id="court"
    name="courtCode"
    label="Gericht"
    groups={courtGroups}
    defaultValue={null}
    {...props}
  />
);

// The server renders the page; until it hydrates, the browser shows this markup.
function serverMarkup(props: Partial<Parameters<typeof CourtSelect>[0]> = {}) {
  const container = document.createElement("div");
  container.innerHTML = renderToString(field(props));
  // Attached, so descriptions resolve their ids.
  document.body.replaceChildren(container);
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
  it("is a search field with a button that asks the server, saving by default", () => {
    const container = serverMarkup();

    const query = within(container).getByRole("searchbox", { name: "Gericht" });
    expect(query).toHaveAttribute("name", "gericht-suche");
    expect(query).toHaveAccessibleDescription(expect.stringContaining("Namen oder dem Code"));
    const search = within(container).getByRole("button", { name: "Suchen" });
    expect(search).toHaveAttribute("name", "intent");
    expect(search).toHaveAttribute("value", "gericht-suchen");
    // The first submit button of the form is the one Enter presses.
    const buttons = container.querySelectorAll("button[type=submit]");
    expect(buttons[0]).toHaveTextContent("Speichern");
    expect(buttons[0]).not.toHaveAttribute("name");
    expect(within(container).queryByRole("radio")).toBeNull();
  });

  it("offers the matches as radio buttons with their Bundesland, one match picked", () => {
    const many = serverMarkup({
      search: {
        query: "München ",
        total: 2,
        courts: [
          { code: "D2000", name: "Oberlandesgericht München", group: "Bayern" },
          { code: "D2100", name: "Landgericht München I", group: "Bayern" },
        ],
      },
    });
    const results = within(many).getByRole("group", { name: "Suchergebnisse für „München“" });
    expect(within(results).getByText("2 Gerichte gefunden.")).toBeInTheDocument();
    const radio = within(results).getByRole("radio", { name: /Oberlandesgericht München/ });
    expect(radio).toHaveAttribute("name", "courtCode");
    expect(radio).toHaveAttribute("value", "D2000");
    expect(radio).toHaveAccessibleName("Oberlandesgericht MünchenBayern");
    expect(
      within(results)
        .getAllByRole("radio")
        .filter((r) => (r as HTMLInputElement).checked),
    ).toEqual([]);
    expect(within(many).getByRole("searchbox", { name: "Gericht" })).toHaveValue("München ");
    expect(many.querySelector("input[name=gericht-gesucht]")).toHaveValue("München ");

    const one = serverMarkup({
      search: {
        query: "D2000",
        total: 1,
        courts: [{ code: "D2000", name: "Oberlandesgericht München", group: "Bayern" }],
      },
    });
    expect(within(one).getByRole("radio")).toBeChecked();
  });

  it("keeps a court picked before, and says when the list is cut or nothing matched", () => {
    const picked = serverMarkup({ defaultValue: "B2402" });
    const group = within(picked).getByRole("group", { name: "Ausgewähltes Gericht" });
    expect(within(group).getByRole("radio", { name: /Amtsgericht Biberach/ })).toBeChecked();

    const cut = serverMarkup({
      defaultValue: "B2402",
      search: {
        query: "Amtsgericht",
        total: 600,
        courts: [{ code: "D2000", name: "Oberlandesgericht München", group: "Bayern" }],
      },
    });
    expect(
      within(cut)
        .getAllByRole("radio")
        .map((r) => (r as HTMLInputElement).value),
    ).toEqual(["B2402", "D2000"]);
    expect(within(cut).getByText(/Die ersten 20 von 600 Gerichten/)).toBeInTheDocument();

    const none = serverMarkup({ search: { query: "xyz", total: 0, courts: [] } });
    expect(within(none).getByText(/Kein Gericht gefunden/)).toBeInTheDocument();
    expect(within(none).queryByRole("group")).toBeNull();
  });

  it("puts the errors at the search field, or at the results once there are some", () => {
    const empty = serverMarkup({ error: "Wählen Sie ein Gericht aus" });
    expect(within(empty).getByRole("searchbox", { name: "Gericht" })).toHaveAccessibleDescription(
      expect.stringContaining("Wählen Sie ein Gericht aus"),
    );

    const query = serverMarkup({
      search: { query: " ", problem: "Geben Sie einen Namen oder Code ein" },
    });
    expect(within(query).getByRole("searchbox", { name: "Gericht" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    const results = serverMarkup({
      error: "Wählen Sie ein Gericht aus",
      search: {
        query: "München",
        total: 1,
        courts: [{ code: "D2000", name: "Oberlandesgericht München", group: "Bayern" }],
      },
    });
    expect(within(results).getByRole("group")).toHaveAccessibleDescription(
      "Wählen Sie ein Gericht aus",
    );
    expect(within(results).getByRole("searchbox")).not.toHaveAttribute("aria-invalid");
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
    const submitted = renderInForm({ defaultValue: "B2402" });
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
