import { act, render, screen, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AgendaCalendarViews } from "./agenda-calendar-views";

const calendar = vi.hoisted(() => ({ fails: false }));

vi.mock("./agenda-calendar", () => ({
  default: () => {
    if (calendar.fails) throw new Error("FullCalendar failed");
    return (
      <div>
        <button type="button">Woche</button>
      </div>
    );
  },
}));

const page = () => {
  const Stub = createRoutesStub([
    {
      path: "/kalender",
      Component: () => (
        <AgendaCalendarViews events={[]}>
          <p>Liste der Tage</p>
        </AgendaCalendarViews>
      ),
    },
  ]);
  return <Stub initialEntries={["/kalender"]} />;
};

describe("AgendaCalendarViews", () => {
  afterEach(() => {
    calendar.fails = false;
    document.body.innerHTML = "";
  });

  it("renders the list of days on the server, which is the page without JavaScript", () => {
    const html = renderToString(page());

    expect(html).toContain("Liste der Tage");
    expect(html).not.toContain("agenda-calendar");
    expect(html).not.toContain("Woche");
  });

  it("hydrates without a mismatch and then shows the calendar in place of the list", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(page());
    document.body.append(container);
    const onRecoverableError = vi.fn();

    await act(async () => {
      hydrateRoot(container, page(), { onRecoverableError });
    });

    expect(await screen.findByRole("button", { name: "Woche" })).toBeVisible();
    await waitFor(() => expect(screen.queryByText("Liste der Tage")).not.toBeInTheDocument());
    expect(container.querySelector(".agenda-calendar")).toBeInTheDocument();
    expect(onRecoverableError).not.toHaveBeenCalled();
  });

  it("keeps the list of days if the calendar fails", async () => {
    calendar.fails = true;
    render(page());

    await waitFor(() => expect(document.querySelector(".agenda-calendar")).toBeInTheDocument());
    expect(await screen.findByText("Liste der Tage")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Woche" })).not.toBeInTheDocument();
  });
});
