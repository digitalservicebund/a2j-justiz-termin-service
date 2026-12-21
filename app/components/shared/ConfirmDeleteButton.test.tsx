import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConfirmDeleteButton } from "./ConfirmDeleteButton";

function renderButton(action = vi.fn(async (_fields: Record<string, unknown>) => null)) {
  const Stub = createRoutesStub([
    {
      path: "/",
      action: async ({ request }) => action(Object.fromEntries(await request.formData())),
      Component: () => (
        <ConfirmDeleteButton
          id="loeschen-x"
          label="Court X entfernen"
          title="Court X löschen?"
          message="Court X wird gelöscht."
          fields={{ intent: "delete", id: "x" }}
        />
      ),
    },
  ]);
  render(<Stub initialEntries={["/"]} />);
  return action;
}

// Once open, the dialog is named by its title; closed, it is out of the accessibility tree.
const dialog = () => screen.getByRole("dialog", { name: "Court X löschen?" });
const dialogElement = () => document.getElementById("loeschen-x");

afterEach(() => globalThis.history.replaceState(null, "", "/"));

describe("ConfirmDeleteButton", () => {
  it("asks in a dialog before it deletes", async () => {
    const action = renderButton();
    const user = userEvent.setup();
    const icon = await screen.findByRole("button", { name: "Court X entfernen" });
    expect(dialogElement()).not.toHaveAttribute("open");
    expect(icon).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(icon);

    expect(dialog()).toHaveAttribute("open");
    expect(dialog()).toHaveClass("kern-dialog");
    expect(within(dialog()).getByText("Court X wird gelöscht.")).toBeVisible();
    expect(action).not.toHaveBeenCalled();

    await user.click(within(dialog()).getByRole("button", { name: "Endgültig löschen" }));
    await vi.waitFor(() => expect(action).toHaveBeenCalledWith({ intent: "delete", id: "x" }));
  });

  it("opens and closes with invoker commands, so it works before the page hydrates", async () => {
    renderButton();
    await screen.findByRole("button", { name: "Court X entfernen" });

    expect(screen.getByRole("button", { name: "Court X entfernen" })).toHaveAttribute(
      "command",
      "show-modal",
    );
    expect(screen.getByRole("button", { name: "Court X entfernen" })).toHaveAttribute(
      "commandfor",
      "loeschen-x",
    );
    const cancel = dialogElement()?.querySelector("button[command=close]");
    expect(cancel).toHaveTextContent("Abbrechen");
    expect(cancel).toHaveAttribute("commandfor", "loeschen-x");
  });

  it("closes without deleting on Abbrechen", async () => {
    const action = renderButton();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Court X entfernen" }));
    await user.click(within(dialog()).getByRole("button", { name: "Abbrechen" }));

    expect(dialogElement()).not.toHaveAttribute("open");
    expect(action).not.toHaveBeenCalled();
  });

  it("opens when the address names it", async () => {
    globalThis.history.replaceState(null, "", "/#loeschen-x");
    renderButton();

    await screen.findByRole("button", { name: "Court X entfernen" });
    await vi.waitFor(() => expect(dialog()).toHaveAttribute("open"));
  });
});
