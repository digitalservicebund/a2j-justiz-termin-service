import { render, screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";

import { LoginForm } from "~/components/shared/LoginForm";

function renderForm(props: Parameters<typeof LoginForm>[0] = {}) {
  const Stub = createRoutesStub([{ path: "/", Component: () => <LoginForm {...props} /> }]);
  return render(<Stub />);
}

describe("LoginForm", () => {
  it("renders an empty form without messages", () => {
    const { container } = renderForm();
    expect(screen.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "Anmelden" })).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(container.querySelector(".login-form--error")).toBeNull();
  });

  it("labels the submit button with the given text", () => {
    renderForm({ submitLabel: "Anmelde-Link anfordern" });
    expect(screen.getByRole("button", { name: "Anmelde-Link anfordern" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Anmelden" })).not.toBeInTheDocument();
  });

  it("shows the submitted address again", () => {
    renderForm({ email: "person.a@example.com" });
    expect(screen.getByRole("textbox", { name: "E‑Mail-Adresse" })).toHaveValue(
      "person.a@example.com",
    );
  });

  it("marks the field invalid and describes it with the error", () => {
    const { container } = renderForm({ error: "Etwas stimmt nicht." });
    const input = screen.getByRole("textbox", { name: "E‑Mail-Adresse" });
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("Etwas stimmt nicht.");
    expect(screen.getByRole("alert")).toHaveTextContent("Etwas stimmt nicht.");
    expect(container.querySelector("form")).toHaveClass("login-form--error");
  });

  it("answers without saying whether a link went out, moves focus to it and offers to send it again", () => {
    renderForm({ email: "person.a@example.com", sent: true });
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(
      "Wenn Ihre E‑Mail-Adresse freigeschaltet ist, erhalten Sie in Kürze einen Anmelde-Link. Er ist 5 Minuten gültig und kann nur einmal verwendet werden. Sie haben keine E‑Mail erhalten?",
    );
    expect(status.querySelector("br")).toBeNull();
    // As in the design, nothing follows the link, not even a full stop.
    expect(status).toHaveTextContent(/erhalten\? Anmelde-Link erneut senden$/);
    expect(status).toHaveFocus();
    expect(screen.getByRole("textbox", { name: "E‑Mail-Adresse" })).not.toBeInvalid();
    expect(screen.getByRole("button", { name: "Anmelde-Link erneut senden" })).toHaveAttribute(
      "type",
      "submit",
    );
  });

  it("adds the note to the answer, after the link to send it again", () => {
    renderForm({ sent: true, sentNote: "Nur für ausgewählte Gerichte." });
    expect(screen.getByRole("status")).toHaveTextContent(
      /Anmelde-Link erneut sendenNur für ausgewählte Gerichte\.$/,
    );
  });

  it("lets the form be submitted without browser validation so the server can answer", () => {
    const { container } = renderForm();
    expect(container.querySelector("form")).toHaveAttribute("novalidate");
  });
});
