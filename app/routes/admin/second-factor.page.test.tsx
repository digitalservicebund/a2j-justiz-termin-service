import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import SecondFactor from "./second-factor";
import { codeMessages } from "./second-factor-fields";
import SecondFactorSetup from "./second-factor-setup";

const user = { id: "admin-1", name: "Admin A", email: "admin.a@example.com", roles: ["admin"] };
const qrCode = "data:image/png;base64,iVBORw0KGgo=";

// The page with the loader data of the route and an action that answers with the given error.
function renderPage(Component: () => React.ReactNode, loaderData: object, error: string) {
  const Stub = createRoutesStub([
    {
      path: "/admin/zwei-faktor",
      Component,
      loader: () => loaderData,
      action: () => ({ error }),
    },
  ]);
  render(<Stub initialEntries={["/admin/zwei-faktor"]} />);
}

describe("the code page", () => {
  it("asks for the code from the app and shows what is wrong with it", async () => {
    renderPage(SecondFactor, { user }, codeMessages.wrong);
    const person = userEvent.setup();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Bestätigen Sie Ihre Anmeldung" }),
    ).toBeVisible();
    const field = screen.getByRole("textbox", { name: "Code" });
    expect(field).toHaveAttribute("autocomplete", "one-time-code");
    expect(field).toHaveAttribute("inputmode", "numeric");
    expect(field).toHaveAccessibleDescription("6 Ziffern, zum Beispiel 123456");
    expect(screen.getByText(/Kein Zugriff auf Ihre App\?/)).toBeVisible();

    await person.type(field, "000000");
    await person.click(screen.getByRole("button", { name: "Bestätigen" }));

    expect(await screen.findByText(codeMessages.wrong)).toBeVisible();
    expect(field).toHaveAccessibleDescription(
      `6 Ziffern, zum Beispiel 123456 ${codeMessages.wrong}`,
    );
  });
});

describe("the setup page", () => {
  it("shows the QR code, the secret to type and the field for the first code", async () => {
    renderPage(
      SecondFactorSetup,
      { user, qrCode, secret: "ABCD EFGH IJKL MNOP" },
      codeMessages.locked,
    );
    const person = userEvent.setup();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Richten Sie einen zweiten Faktor ein",
      }),
    ).toBeVisible();
    expect(screen.getByRole("img", { name: "QR-Code für die Authenticator-App" })).toHaveAttribute(
      "src",
      qrCode,
    );
    expect(screen.getByText("ABCD EFGH IJKL MNOP")).toBeVisible();

    await person.type(screen.getByRole("textbox", { name: "Code" }), "000000");
    await person.click(screen.getByRole("button", { name: "Einrichten" }));
    expect(await screen.findByText(codeMessages.locked)).toBeVisible();
  });
});
