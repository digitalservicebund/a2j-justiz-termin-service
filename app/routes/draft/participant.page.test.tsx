import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub, data } from "react-router";
import { describe, expect, it } from "vitest";

import type { ContactMethod } from "~/lib/web/paths";

import CreateTerminParticipant from "./participant";
import {
  emptyParticipant,
  type ParticipantErrors,
  type ParticipantFields,
} from "./participant.schema";

const judge = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter" as const],
};

// Renders the page for the given way with the given saved values. A submit answers with `rejected`.
function renderPage(
  method: ContactMethod,
  values: ParticipantFields = emptyParticipant,
  rejected?: { values: ParticipantFields; errors: ParticipantErrors },
) {
  const Stub = createRoutesStub([
    {
      path: "/overview/:appointmentId/verfahrensbeteiligte/:participantId",
      Component: CreateTerminParticipant,
      loader: () => ({ user: judge, cancelHref: "/overview/new?entwurf=d1", method, values }),
      action: () => data(rejected, { status: 400 }),
    },
  ]);
  render(<Stub initialEntries={["/overview/d1/verfahrensbeteiligte/neu"]} />);
}

describe("CreateTerminParticipant", () => {
  it("asks for the SAFE-ID and an optional name, without an e-mail field", async () => {
    renderPage("safe-id");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Wie lautet die SAFE-ID der Person?" }),
    ).toBeVisible();
    expect(screen.getByText("Verfahrensbeteiligte")).toBeVisible();
    const safeId = screen.getByRole("textbox", { name: "SAFE-ID" });
    expect(safeId).toHaveAttribute("name", "safeId");
    expect(safeId).toHaveAttribute("spellcheck", "false");
    expect(screen.getByRole("textbox", { name: "Name - Optional" })).toHaveAccessibleDescription(
      "Ergänzen Sie den Namen, wenn Sie keine persönliche SAFE-ID der Person haben.",
    );
    expect(screen.queryByRole("textbox", { name: /E-Mail-Adresse/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Abbrechen" })).toHaveAttribute(
      "href",
      "/overview/new?entwurf=d1",
    );
    expect(screen.getByRole("button", { name: "Speichern" })).toBeEnabled();
  });

  it("asks for the e-mail address and an optional name, without a SAFE-ID field", async () => {
    renderPage("e-mail");

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Wie lautet die E-Mail-Adresse der Person?",
      }),
    ).toBeVisible();
    const email = screen.getByRole("textbox", { name: "E-Mail-Adresse" });
    expect(email).toHaveAttribute("name", "email");
    expect(email).toHaveAttribute("type", "email");
    expect(screen.getByRole("textbox", { name: "Name - Optional" })).toHaveAccessibleDescription(
      "Ergänzen Sie den Namen, wenn Sie keine persönliche E-Mail-Adresse der Person haben.",
    );
    expect(screen.queryByRole("textbox", { name: /SAFE-ID/ })).toBeNull();
  });

  it("starts with the saved values of a person", async () => {
    renderPage("e-mail", { contact: "person.b@example.com", name: "Person B" });

    expect(await screen.findByRole("textbox", { name: "E-Mail-Adresse" })).toHaveValue(
      "person.b@example.com",
    );
    expect(screen.getByRole("textbox", { name: "Name - Optional" })).toHaveValue("Person B");
  });

  it.each<[ContactMethod, string, string, string]>([
    ["e-mail", "E-Mail-Adresse", "person.b@", "Geben Sie eine gültige E-Mail-Adresse an."],
    ["e-mail", "E-Mail-Adresse", "", "Geben Sie eine E-Mail-Adresse an."],
    ["safe-id", "SAFE-ID", "DE.Example.a1", "Geben Sie eine gültige SAFE-ID an."],
    ["safe-id", "SAFE-ID", "", "Geben Sie eine SAFE-ID an."],
  ])(
    "flags the field of the %s page and keeps what was typed",
    async (method, label, typed, message) => {
      renderPage(method, emptyParticipant, {
        values: { contact: typed, name: "Person B" },
        errors: { contact: message },
      });

      await userEvent.click(await screen.findByRole("button", { name: "Speichern" }));

      expect(await screen.findByText(message)).toBeVisible();
      const field = screen.getByRole("textbox", { name: label });
      expect(field).toHaveAttribute("aria-invalid", "true");
      expect(field).toHaveAccessibleDescription(message);
      expect(field).toHaveValue(typed);
      expect(screen.getByRole("textbox", { name: "Name - Optional" })).toHaveValue("Person B");
    },
  );

  it("flags a name that is too long", async () => {
    renderPage("safe-id", emptyParticipant, {
      values: { contact: "", name: "A".repeat(101) },
      errors: { name: "Der Name darf höchstens 100 Zeichen lang sein." },
    });

    await userEvent.click(await screen.findByRole("button", { name: "Speichern" }));

    expect(await screen.findByText("Der Name darf höchstens 100 Zeichen lang sein.")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Name - Optional" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByRole("textbox", { name: "SAFE-ID" })).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});
