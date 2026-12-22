import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";
import { withPilotFeatures } from "~tests/pilot-features";

import { slotInput } from "./draft.kitchen-sink";
import { emptySlot } from "./schema";
import CreateTerminSlot from "./slot";

const judge = { id: "1", name: "Judge A", email: "judge.a@example.com", roles: ["richter"] };

const loaderData = (values = emptySlot) => ({
  user: judge,
  isNew: true,
  cancelHref: "/overview/new?entwurf=d1",
  values,
});

const warnings = [
  "Am 25. Dezember 2026 ist bundesweiter Feiertag (1. Weihnachtstag).",
  "Der 25. Dezember 2026 ist ein Freitag. Ihre Sitzungstage sind Dienstag und Donnerstag.",
];

function renderPage(actionData?: object, values = emptySlot) {
  const Stub = createRoutesStub(
    withPilotFeatures(
      ["native-date-time"],
      [
        {
          path: "/overview/:appointmentId/zeitfenster/:slotId",
          Component: CreateTerminSlot,
          loader: () => loaderData(values),
          action: () => actionData ?? null,
        },
      ],
    ),
  );
  render(<Stub initialEntries={["/overview/d1/zeitfenster/neu"]} />);
}

describe("CreateTerminSlot", () => {
  it("shows the prefilled times of a new slot and an empty date", async () => {
    renderPage(undefined, { ...slotInput("", "08:30", "16:00"), day: "", month: "", year: "" });

    expect(await screen.findByLabelText("Datum")).toHaveValue("");
    expect(screen.getByLabelText("Beginn")).toHaveValue("08:30");
    expect(screen.getByLabelText("Ende")).toHaveValue("16:00");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("lists the warnings after Speichern, linked to the date, and keeps what was entered", async () => {
    renderPage({
      values: slotInput("2026-12-25", "08:00", "17:00"),
      errors: {},
      warnings,
      acknowledgement: "2026-12-25T08:00/17:00",
    });

    await userEvent.click(await screen.findByRole("button", { name: "Speichern" }));

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Bitte überprüfen Sie das Zeitfenster.")).toBeInTheDocument();
    const links = within(alert).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(warnings);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["#date", "#date"]);
    expect(screen.getByLabelText("Datum")).toHaveValue("2026-12-25");
    expect(document.querySelector('input[name="bestaetigt"]')).toHaveValue(
      "2026-12-25T08:00/17:00",
    ); // Saving the same slot again takes it as it is, and the button says so.
    expect(screen.getByRole("button", { name: "Trotzdem speichern" })).toBeVisible();
  });

  it("shows errors without a warning or an acknowledgement", async () => {
    renderPage({
      values: slotInput("2026-12-25", "09:00", "08:00"),
      errors: { range: "Die Endzeit muss nach der Startzeit liegen" },
    });

    await userEvent.click(await screen.findByRole("button", { name: "Speichern" }));

    expect(
      await screen.findByText("Die Endzeit muss nach der Startzeit liegen"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Bitte überprüfen Sie das Zeitfenster.")).not.toBeInTheDocument();
    expect(document.querySelector('input[name="bestaetigt"]')).toBeNull();
  });
});
