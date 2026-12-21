import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SurveyLinkField } from "~/components/shared/SurveyLinkField";

const url = "https://example.com/anfrage/0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

function renderStatic() {
  const container = document.createElement("div");
  container.innerHTML = renderToString(<SurveyLinkField id="link" url={url} />);
  return container;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SurveyLinkField", () => {
  it("without JavaScript shows the whole link in a labelled, read-only field with a copy hint", () => {
    const html = renderToString(<SurveyLinkField id="link" url={url} />);
    expect(html).not.toContain("<button");

    document.body.append(renderStatic());
    const field = screen.getByRole("textbox", { name: "Link zur Terminanfrage" });
    expect(field).toHaveValue(url);
    expect(field).toHaveAttribute("readonly");
    expect(field).toHaveAccessibleDescription(/Strg\+C/);
    document.body.replaceChildren();
  });

  it("with JavaScript shows the link and a copy button instead of the field", () => {
    render(<SurveyLinkField id="link" url={url} />);

    expect(screen.getByRole("link", { name: /öffnet in neuem Tab/ })).toHaveAttribute("href", url);
    expect(
      screen.getByRole("button", { name: "Link zur Terminanfrage kopieren" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("copies the link and announces it", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(<SurveyLinkField id="link" url={url} />);

    await user.click(screen.getByRole("button", { name: "Link zur Terminanfrage kopieren" }));

    expect(writeText).toHaveBeenCalledWith(url);
    expect(screen.getByRole("status")).toHaveTextContent("Link kopiert");
  });

  it("changes the announcement on every copy, so screen readers announce a repeated copy", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(<SurveyLinkField id="link" url={url} />);
    const button = screen.getByRole("button", { name: "Link zur Terminanfrage kopieren" });

    await user.click(button);
    const first = screen.getByRole("status").textContent;
    await user.click(button);
    const second = screen.getByRole("status").textContent;
    await user.click(button);

    expect(second).not.toBe(first);
    expect(second?.trim()).toBe("Link kopiert");
    expect(screen.getByRole("status").textContent).toBe(first);
  });

  it("falls back to the field with the link selected when copying fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    render(<SurveyLinkField id="link" url={url} />);

    await user.click(screen.getByRole("button", { name: "Link zur Terminanfrage kopieren" }));

    const field = screen.getByRole("textbox", { name: "Link zur Terminanfrage" });
    expect(field).toHaveValue(url);
    expect(field).toHaveFocus();
    expect((field as HTMLTextAreaElement).selectionStart).toBe(0);
    expect((field as HTMLTextAreaElement).selectionEnd).toBe(url.length);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Der Link konnte nicht kopiert werden. Kopieren Sie ihn aus dem Feld.",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("falls back to the field when the browser has no Clipboard API", async () => {
    const user = userEvent.setup();
    render(<SurveyLinkField id="link" url={url} />);
    vi.spyOn(navigator, "clipboard", "get").mockReturnValue(undefined as unknown as Clipboard);

    await user.click(screen.getByRole("button", { name: "Link zur Terminanfrage kopieren" }));

    expect(screen.getByRole("textbox", { name: "Link zur Terminanfrage" })).toHaveFocus();
  });
});
