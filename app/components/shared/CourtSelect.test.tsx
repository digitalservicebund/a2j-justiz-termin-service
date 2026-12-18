import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { courtGroups } from "~/core/domain/court/court";

import { filterOptions } from "./autoSuggest/AutoSuggestInput";
import { courtOptions, CourtSelect } from "./CourtSelect";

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

const combobox = () => screen.getByRole("combobox", { name: "Gericht" });

const submittedField = () => document.querySelector<HTMLInputElement>('input[name="courtCode"]');

describe("CourtSelect from the server", () => {
  afterEach(() => document.body.replaceChildren());

  it("is already the field with suggestions, with the picked court", () => {
    const container = serverMarkup({ defaultValue: "B2402" });

    const input = within(container).getByRole("combobox", { name: "Gericht" });
    expect(input.tagName).toBe("INPUT");
    expect(input).toHaveAttribute("aria-autocomplete", "list");
    expect(within(container).getByText("Amtsgericht Biberach an der Riß")).toBeInTheDocument();
    expect(container.querySelector('input[name="courtCode"]')).toHaveValue("B2402");
    expect(container.querySelector("select")).toBeNull();
  });

  it("links the hint and the error to the field", () => {
    const container = serverMarkup({ hint: "Pflichtfeld.", error: "Wählen Sie ein Gericht aus." });

    const input = within(container).getByRole("combobox", { name: "Gericht" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "court-hint court-error");
  });
});

describe("CourtSelect in the browser", () => {
  it("is a field with suggestions that shows the name of the picked court", async () => {
    renderInForm({ defaultValue: "B2402" });

    const input = combobox();
    expect(input).toHaveAttribute("aria-autocomplete", "list");
    expect(screen.getByText("Amtsgericht Biberach an der Riß")).toBeInTheDocument();
    expect(submittedField()).toHaveValue("B2402");
  });

  it("offers Testgericht as soon as the field is active, and nothing else before the third character", async () => {
    const submitted = renderInForm();
    const user = userEvent.setup();

    await user.click(combobox());
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "TestgerichtTest",
    ]);

    await user.keyboard("Ob");
    expect(screen.queryByRole("option")).toBeNull();
    await user.clear(screen.getByRole("combobox", { name: "Gericht" }));
    await user.keyboard("te");
    await user.click(await screen.findByRole("option", { name: /Testgericht/ }));
    await user.click(screen.getByRole("button", { name: "Speichern" }));

    expect(submitted).toHaveBeenCalledWith("F-TEST");
  });

  it("suggests courts by name with their Bundesland and submits the code", async () => {
    const submitted = renderInForm();
    const user = userEvent.setup();

    await user.type(combobox(), "Oberlandesgericht Mün");
    const option = await screen.findByRole("option", { name: /Oberlandesgericht München/ });
    expect(option).toHaveTextContent("Oberlandesgericht MünchenBayern");
    // The typed text is bold.
    expect(within(option).getByText("Oberlandesgericht Mün").tagName).toBe("STRONG");
    await user.click(option);
    await user.click(screen.getByRole("button", { name: "Speichern" }));

    expect(submitted).toHaveBeenCalledWith("D2000");
  });

  it("finds a court by its code", async () => {
    renderInForm();
    const user = userEvent.setup();

    await user.type(combobox(), "B2402");

    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "Amtsgericht Biberach an der RißBaden-Württemberg",
    ]);
  });

  it("says so in German when no court matches", async () => {
    renderInForm();
    const user = userEvent.setup();

    await user.type(combobox(), "gibt es nicht");

    expect(await screen.findAllByText("Kein Gericht gefunden")).not.toHaveLength(0);
  });

  it("submits nothing until a court is picked", async () => {
    const submitted = renderInForm();

    await userEvent.setup().click(screen.getByRole("button", { name: "Speichern" }));

    expect(submitted).toHaveBeenCalledWith("");
  });

  it("clears the court with its button without touching the rest of the form", async () => {
    const submitted = renderInForm({ defaultValue: "B2402" });
    const user = userEvent.setup();

    const clear = screen.getByRole("button", { name: "Eingabe löschen" });
    expect(clear).toHaveAttribute("type", "button");
    await user.click(clear);
    await user.click(screen.getByRole("button", { name: "Speichern" }));

    expect(submitted).toHaveBeenCalledWith("");
  });

  it("keeps the court of a rejected submit and links the error", async () => {
    renderInForm({ defaultValue: "D2000", error: "Wählen Sie ein Gericht aus der Liste aus" });

    const input = combobox();
    expect(screen.getByText("Oberlandesgericht München")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(
      expect.stringContaining("Wählen Sie ein Gericht aus der Liste aus"),
    );
  });
});

describe("filterOptions", () => {
  const options = courtOptions([
    { label: "Land X", courts: [{ code: "X1", name: "Court X" }] },
    { label: "Land Y", courts: [{ code: "Y1", name: "Court Y" }] },
  ]);

  it("matches the label anywhere and the value at its start, ignoring case", () => {
    expect(filterOptions(options, "court y")).toEqual([
      { value: "Y1", label: "Court Y", subDescription: "Land Y" },
    ]);
    expect(filterOptions(options, " x1")).toEqual([
      { value: "X1", label: "Court X", subDescription: "Land X" },
    ]);
    expect(filterOptions(options, "1")).toEqual([]);
  });
});
