import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NumberStepper } from "~/components/shared/NumberStepper";

const props = {
  id: "tage",
  name: "tage",
  label: "Tage",
  defaultValue: "5",
  min: 0,
  max: 10,
  decreaseLabel: "Einen Tag weniger",
  increaseLabel: "Einen Tag mehr",
};

const input = () => screen.getByRole("spinbutton", { name: "Tage" });

describe("NumberStepper", () => {
  it("is a plain number input without JavaScript, with no dead buttons", () => {
    const html = renderToString(<NumberStepper {...props} />);
    expect(html).toContain('type="number"');
    expect(html).toContain('name="tage"');
    expect(html).toContain('value="5"');
    expect(html).toContain('min="0"');
    expect(html).toContain('max="10"');
    expect(html).not.toContain("Einen Tag");
  });

  it("adds a minus and a plus button with accessible names once hydrated", async () => {
    const user = userEvent.setup();
    render(<NumberStepper {...props} />);

    await user.click(screen.getByRole("button", { name: "Einen Tag mehr" }));
    await user.click(screen.getByRole("button", { name: "Einen Tag mehr" }));
    expect(input()).toHaveValue(7);

    await user.click(screen.getByRole("button", { name: "Einen Tag weniger" }));
    expect(input()).toHaveValue(6);
  });

  it("stays within the bounds and disables the button at a bound", async () => {
    const user = userEvent.setup();
    render(<NumberStepper {...props} defaultValue="9" />);

    await user.click(screen.getByRole("button", { name: "Einen Tag mehr" }));
    expect(input()).toHaveValue(10);
    expect(screen.getByRole("button", { name: "Einen Tag mehr" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Einen Tag weniger" })).toBeEnabled();
  });

  it("starts from the nearest bound when the field holds no number", async () => {
    const user = userEvent.setup();
    render(<NumberStepper {...props} defaultValue="" />);

    await user.click(screen.getByRole("button", { name: "Einen Tag mehr" }));
    expect(input()).toHaveValue(0);

    await user.clear(input());
    await user.click(screen.getByRole("button", { name: "Einen Tag weniger" }));
    expect(input()).toHaveValue(10);
  });

  it("brings a number outside the bounds back within them", async () => {
    const user = userEvent.setup();
    render(<NumberStepper {...props} defaultValue="61" />);

    await user.click(screen.getByRole("button", { name: "Einen Tag weniger" }));
    expect(input()).toHaveValue(10);
  });

  it("keeps what is typed", async () => {
    const user = userEvent.setup();
    render(<NumberStepper {...props} />);

    await user.clear(input());
    await user.type(input(), "3");
    expect(input()).toHaveValue(3);
  });

  it("shows an error linked to the input", () => {
    render(<NumberStepper {...props} error="Bitte eine Zahl." />);

    expect(input()).toHaveAttribute("aria-invalid", "true");
    expect(input()).toHaveAccessibleDescription("Bitte eine Zahl.");
  });
});
