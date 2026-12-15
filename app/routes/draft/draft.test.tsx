import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { berlinInstant } from "~/core/domain/time/time-zone";

import CreateTerminConfirm, { action as confirmAction, loader as confirmLoader } from "./confirm";
import CreateTermin, { action, loader } from "./draft";
import CreateTerminParticipant, {
  action as participantAction,
  loader as participantLoader,
} from "./participant";
import { MAX_PARTICIPANTS } from "./participant.schema";
import CreateTerminSlot, { action as slotAction, loader as slotLoader } from "./slot";

type Slot = { id: string; start: Temporal.Instant; end: Temporal.Instant };
type Person = { id: string; email: string | null; safeId: string | null; name: string | null };
type Draft = {
  id: string;
  status: string;
  aktenzeichen: string;
  minDurationMinutes: number | null;
  courtCode: string | null;
  responseDeadline: Temporal.PlainDate | null;
  slots: Slot[];
  participants: Person[];
};
type Details = {
  aktenzeichen: string;
  minDurationMinutes?: number | null;
  courtCode?: string | null;
  responseDeadline?: Temporal.PlainDate | null;
};

const drafts = vi.hoisted(() => new Map<string, Draft>());
// The judge's court, as the fake of the richter adapter keeps it. Only administrators change it.
const richter = vi.hoisted(() => ({ court: "B2402" as string | null, workingDays: 3 }));
// Whether the judge switched on the pilot feature "min-duration".
const pilot = vi.hoisted(() => ({ minDuration: true }));

// A fake of the database adapter: drafts live in a map, so the pages can be exercised end to end.
vi.mock("~/adapters/appointments/appointments.server", () => {
  let counter = 0;
  return {
    createDraftAppointment: vi.fn(async (_db, _userId, { courtCode, ...details }: Details) => {
      drafts.set("abc", {
        id: "abc",
        status: "draft",
        ...details,
        minDurationMinutes: details.minDurationMinutes ?? null,
        courtCode: courtCode ?? null,
        responseDeadline: details.responseDeadline ?? null,
        slots: [],
        participants: [],
      });
      return "abc";
    }),
    updateDraftDetails: vi.fn(
      async (_db, _userId, id: string, { courtCode, minDurationMinutes, ...details }: Details) => {
        const draft = drafts.get(id);
        if (draft) Object.assign(draft, details);
        if (draft && minDurationMinutes !== undefined)
          draft.minDurationMinutes = minDurationMinutes;
        if (draft && courtCode !== undefined) draft.courtCode = courtCode;
        return Boolean(draft);
      },
    ),
    addDraftSlot: vi.fn(
      async (
        _db,
        _userId,
        id: string,
        range: { start: Temporal.Instant; end: Temporal.Instant },
      ) => {
        const draft = drafts.get(id);
        draft?.slots.push({ id: `slot-${(counter += 1)}`, ...range });
        return Boolean(draft);
      },
    ),
    updateDraftSlot: vi.fn(
      async (
        _db,
        _userId,
        id: string,
        slotId: string,
        range: { start: Temporal.Instant; end: Temporal.Instant },
      ) => {
        const slot = drafts.get(id)?.slots.find((candidate) => candidate.id === slotId);
        if (slot) Object.assign(slot, range);
        return Boolean(slot);
      },
    ),
    deleteDraftSlot: vi.fn(async (_db, _userId, id: string, slotId: string) => {
      const draft = drafts.get(id);
      const before = draft?.slots.length ?? 0;
      if (draft) draft.slots = draft.slots.filter((slot) => slot.id !== slotId);
      return Boolean(draft) && draft!.slots.length < before;
    }),
    deleteDraftIfEmpty: vi.fn(async (_db, _userId, id: string) => {
      const draft = drafts.get(id);
      if (!draft || draft.aktenzeichen.trim() !== "") return false;
      if (draft.minDurationMinutes !== null) return false;
      if (draft.slots.length > 0 || draft.participants.length > 0) return false;
      drafts.delete(id);
      return true;
    }),
    getAppointment: vi.fn(async (_db, _userId, id: string) => {
      const draft = drafts.get(id);
      return (
        draft && {
          ...draft,
          slots: [...draft.slots].sort((a, b) => Temporal.Instant.compare(a.start, b.start)),
        }
      );
    }),
    nextCalendarSequence: vi.fn(async () => 1),
    publishAppointment: vi.fn(async () => true),
  };
});
vi.mock("~/adapters/appointments/participants.server", () => {
  let counter = 0;
  return {
    listParticipants: vi.fn(async (_db, _userId, id: string) => drafts.get(id)?.participants ?? []),
    addDraftParticipant: vi.fn(async (_db, _userId, id: string, person: Partial<Person>) => {
      const draft = drafts.get(id);
      draft?.participants.push({
        id: `person-${(counter += 1)}`,
        email: null,
        safeId: null,
        name: null,
        ...person,
      });
      return Boolean(draft);
    }),
    updateDraftParticipant: vi.fn(
      async (_db, _userId, id: string, personId: string, person: Partial<Person>) => {
        const found = drafts.get(id)?.participants.find((candidate) => candidate.id === personId);
        if (found) Object.assign(found, person);
        return Boolean(found);
      },
    ),
    deleteDraftParticipant: vi.fn(async (_db, _userId, id: string, personId: string) => {
      const draft = drafts.get(id);
      const before = draft?.participants.length ?? 0;
      if (draft) draft.participants = draft.participants.filter((p) => p.id !== personId);
      return Boolean(draft) && draft!.participants.length < before;
    }),
  };
});
vi.mock("~/adapters/users/richter.server", () => ({
  getCourt: vi.fn(async () => richter.court),
  getResponseWorkingDays: vi.fn(async () => richter.workingDays),
}));
vi.mock("~/adapters/users/sitzungstage.server", () => ({
  getHearingHours: vi.fn(async () => null),
  listSitzungstage: vi.fn(async () => []),
}));
vi.mock("~/adapters/users/pilot-features.server", () => ({
  isPilotFeatureEnabled: vi.fn(async () => pilot.minDuration),
}));
vi.mock("~/lib/email/send-termin-created-email", () => ({ sendTerminCreatedEmail: vi.fn() }));
vi.mock("~/database/database", () => ({ getDb: () => ({}) }));
vi.mock("~/adapters/session/session", () => ({
  requireRole: vi.fn().mockResolvedValue({
    id: "1",
    name: "Judge A",
    email: "judge.a@example.com",
    roles: ["richter"],
  }),
}));

// Far in the future, so the "no past dates" rule never trips these tests.
const at = (day: number, hour: number, minute = 0) =>
  berlinInstant(Temporal.PlainDateTime.from({ year: 2099, month: 1, day, hour, minute }));

function addSlot(day: number, hour: number, endHour: number) {
  drafts.get("abc")!.slots.push({
    id: `seed-${day}-${hour}`,
    start: at(day, hour),
    end: at(day, endHour),
  });
}

function seedDraft(
  aktenzeichen = "574 C 65412/26",
  slots: Array<[number, number, number]> = [],
  participants: Person[] = [],
  // No seeded slot is shorter than an hour.
  minDurationMinutes: number | null = 60,
  courtCode: string | null = "B2402",
  // Before the seeded slots, so that none of them comes before the Rückmeldedatum ends.
  deadline: string | null = "2098-12-30",
) {
  // Copies, so that a test that edits a person cannot change the fixture for the next one.
  const copies = participants.map((person) => ({ ...person }));
  drafts.set("abc", {
    id: "abc",
    status: "draft",
    aktenzeichen,
    minDurationMinutes,
    courtCode,
    responseDeadline: deadline === null ? null : Temporal.PlainDate.from(deadline),
    slots: [],
    participants: copies,
  });
  for (const [day, hour, endHour] of slots) addSlot(day, hour, endHour);
}

beforeEach(() => {
  drafts.clear();
  richter.court = "B2402";
  richter.workingDays = 3;
  pilot.minDuration = true;
  vi.clearAllMocks();
});

function renderPage(entry = "/overview/new") {
  const Stub = createRoutesStub([
    { path: "/overview/new", Component: CreateTermin, action, loader },
    {
      path: "/overview/:appointmentId/zeitfenster/:slotId",
      Component: CreateTerminSlot,
      action: slotAction,
      loader: slotLoader,
    },
    {
      path: "/overview/:appointmentId/verfahrensbeteiligte/:participantId",
      Component: CreateTerminParticipant,
      action: participantAction,
      loader: participantLoader,
    },
    {
      path: "/overview/:appointmentId/confirm",
      Component: CreateTerminConfirm,
      action: confirmAction,
      loader: confirmLoader,
    },
    { path: "/overview", Component: () => <h1>Übersicht</h1> },
  ]);
  return render(<Stub initialEntries={[entry]} />);
}

const MIN_DURATION = "Mindestdauer der Verhandlung in Minuten";
const user = () => userEvent.setup();

async function fillSlot(day: string, start: [string, string], end: [string, string]) {
  const typist = user();
  const type = async (group: string, label: string, value: string) => {
    const field = within(screen.getByRole("group", { name: group })).getByRole("textbox", {
      name: label,
    });
    await typist.clear(field);
    await typist.type(field, value);
  };
  await type("Datum", "Tag", day);
  await type("Datum", "Monat", "1");
  await type("Datum", "Jahr", "2099");
  await type("Beginn", "Stunde", start[0]);
  await type("Beginn", "Minute", start[1]);
  await type("Ende", "Stunde", end[0]);
  await type("Ende", "Minute", end[1]);
}

const tableRows = (name: string) =>
  within(screen.getByRole("table", { name })).getAllByRole("row").slice(1);
const rows = () => tableRows("Zeitfenster");
const personRows = () => tableRows("Verfahrensbeteiligte");

describe("CreateTermin form", () => {
  it("starts with the Aktenzeichen, empty tables and buttons to add a person and a slot", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Geben Sie die Verhandlungsdaten an" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("");
    const minDuration = screen.getByRole("textbox", { name: MIN_DURATION });
    expect(minDuration).toHaveValue("");
    expect(minDuration).toHaveAccessibleDescription(
      "Zum Beispiel 15, 30, 60, 90 oder 120. Kein Zeitfenster darf kürzer sein.",
    );
    expect(
      screen.getByRole("heading", { name: "Optional: Verfahrensbeteiligte" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Alternativ zur SAFE-ID oder E-Mail-Adresse können Sie den Link zur Terminanfrage später selbst versenden.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "Zeitfenster" })).toBeInTheDocument();
    expect(personRows().map((row) => row.textContent)).toEqual([
      "Sie haben keine Verfahrensbeteiligten hinzugefügt.",
    ]);
    expect(rows().map((row) => row.textContent)).toEqual([
      "Sie haben keine Zeitfenster hinzugefügt.",
    ]);
    for (const name of ["Verfahrensbeteiligte", "Zeitfenster"]) {
      const table = screen.getByRole("table", { name });
      const [emptyCell] = within(tableRows(name)[0]).getAllByRole("cell");
      expect(emptyCell).toHaveAttribute(
        "colspan",
        String(within(table).getAllByRole("columnheader").length),
      );
    }
    expect(screen.getByRole("button", { name: "Person mit SAFE-ID hinzufügen" })).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Person mit E-Mail-Adresse hinzufügen" }),
    ).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Person hinzufügen" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zeitfenster hinzufügen" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Abbrechen" })).toBeInTheDocument();
  });

  it("lists the saved time slots with edit, copy and delete actions", async () => {
    seedDraft("A 1", [
      [7, 9, 11],
      [5, 10, 14],
    ]);
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("table", { name: "Zeitfenster" });
    expect(screen.getByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("A 1");
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining("Montag, 5. Januar 209910:00 bis 14:00"),
      expect.stringContaining("Mittwoch, 7. Januar 209909:00 bis 11:00"),
    ]);
    expect(screen.queryByText(/Feiertag/)).not.toBeInTheDocument();
    const first = within(rows()[0]!);
    for (const verb of ["bearbeiten", "kopieren", "löschen"]) {
      expect(
        first.getByRole("button", {
          name: `Zeitfenster Montag, 5. Januar 2099, 10:00 bis 14:00 ${verb}`,
        }),
      ).toBeInTheDocument();
    }
  });
});

describe("CreateTermin public holidays", () => {
  it("warns about a slot on a public holiday at the court and names the holiday", async () => {
    // Heilige Drei Könige, a holiday in Baden-Württemberg, where court B2402 is.
    seedDraft("A 1", [
      [5, 10, 14],
      [6, 9, 11],
    ]);
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("table", { name: "Zeitfenster" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ein Zeitfenster liegt auf einem Feiertag.",
    );
    const [workingDay, holiday] = rows();
    expect(workingDay).not.toHaveTextContent("Feiertag");
    expect(holiday).toHaveTextContent("Feiertag: Heilige Drei Könige");
    // It is a warning: the slot can still be kept and the draft continued.
    expect(screen.getByRole("button", { name: "Weiter" })).toBeEnabled();
  });

  it("counts every slot on a holiday", async () => {
    seedDraft("A 1", [
      [1, 9, 11],
      [6, 9, 11],
      [6, 13, 15],
    ]);
    renderPage("/overview/new?entwurf=abc");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "3 Zeitfenster liegen auf einem Feiertag.",
    );
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining("Feiertag: Neujahr"),
      expect.stringContaining("Feiertag: Heilige Drei Könige"),
      expect.stringContaining("Feiertag: Heilige Drei Könige"),
    ]);
  });

  it("takes the holidays of the Bundesland of the court", async () => {
    // Heilige Drei Könige is a working day in Berlin, where court F1101 is.
    richter.court = "F1101";
    seedDraft("A 1", [[6, 9, 11]], [], 60, "F1101");
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("table", { name: "Zeitfenster" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/Feiertag/)).not.toBeInTheDocument();
  });

  it("only warns about nationwide holidays while the judge has no court", async () => {
    richter.court = null;
    seedDraft(
      "A 1",
      [
        [1, 9, 11],
        [6, 9, 11],
      ],
      [],
      60,
      null,
    );
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("table", { name: "Zeitfenster" });
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining("Feiertag: Neujahr"),
      expect.not.stringContaining("Feiertag"),
    ]);
  });

  it("warns on the review before publishing", async () => {
    // The review step offers 5 and 6 January; 6 January is a holiday at court B2402.
    await reviewStep();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ein Zeitfenster liegt auf einem Feiertag.",
    );
    expect(screen.getByText("Feiertag: Heilige Drei Könige")).toBeVisible();
    expect(screen.getByRole("button", { name: "Terminanfrage erstellen" })).toBeEnabled();
  });
});

describe("CreateTermin participants", () => {
  const personA = { id: "a", email: "person.a@example.com", safeId: null, name: null };
  const personB = { id: "b", email: null, safeId: null, name: "Person B" };
  const personC = { id: "c", email: null, safeId: "DE.Example.c1", name: null };

  it("lists the people with their SAFE-ID or address and name, and edit and delete actions", async () => {
    seedDraft("A 1", [], [personA, personB, personC]);
    renderPage("/overview/new?entwurf=abc");

    const table = await screen.findByRole("table", { name: "Verfahrensbeteiligte" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["SAFE-ID / E-Mail-Adresse", "Name", "Aktionen"]);
    expect(personRows().map((row) => row.textContent)).toEqual([
      expect.stringContaining("person.a@example.com"),
      expect.stringContaining("Person B"),
      expect.stringContaining("DE.Example.c1"),
    ]);
    expect(
      within(personRows()[2]!).getByRole("button", { name: "Person DE.Example.c1 bearbeiten" }),
    ).toBeEnabled();
    const first = within(personRows()[0]!);
    expect(
      first.getByRole("button", { name: "Person person.a@example.com bearbeiten" }),
    ).toBeEnabled();
    expect(
      first.getByRole("button", { name: "Person person.a@example.com löschen" }),
    ).toBeEnabled();
    expect(first.queryByRole("button", { name: /kopieren/ })).not.toBeInTheDocument();
    expect(
      within(personRows()[1]!).getByRole("button", { name: "Person Person B bearbeiten" }),
    ).toBeEnabled();
  });

  it.each([
    ["Person mit SAFE-ID hinzufügen", "Wie lautet die SAFE-ID der Person?"],
    ["Person mit E-Mail-Adresse hinzufügen", "Wie lautet die E-Mail-Adresse der Person?"],
  ])("opens the page of a new person from %s", async (button, question) => {
    seedDraft("A 1");
    renderPage("/overview/new?entwurf=abc");

    await user().click(await screen.findByRole("button", { name: button }));

    expect(await screen.findByRole("heading", { level: 1, name: question })).toBeVisible();
  });

  it("disables both buttons to add a person at the maximum and says why", async () => {
    seedDraft(
      "A 1",
      [],
      Array.from({ length: MAX_PARTICIPANTS }, (_, index) => ({
        id: `p${index}`,
        email: `person.${index}@example.com`,
        safeId: null,
        name: null,
      })),
    );
    renderPage("/overview/new?entwurf=abc");

    for (const name of ["Person mit SAFE-ID hinzufügen", "Person mit E-Mail-Adresse hinzufügen"]) {
      const button = await screen.findByRole("button", { name });
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription("Sie können höchstens 20 Personen angeben.");
    }
  });

  it("goes back from the page of a person without saving", async () => {
    seedDraft("A 1");
    renderPage("/overview/abc/verfahrensbeteiligte/neu?mit=e-mail");
    await user().type(
      await screen.findByRole("textbox", { name: /^E-Mail-Adresse/ }),
      "a@example.com",
    );

    await user().click(screen.getByRole("link", { name: "Abbrechen" }));

    expect(await screen.findByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("A 1");
    expect(drafts.get("abc")!.participants).toHaveLength(0);
  });

  it("continues to the review without any person", async () => {
    seedDraft("A 1", [
      [5, 9, 10],
      [6, 9, 10],
    ]);
    renderPage("/overview/new?entwurf=abc");

    await user().click(await screen.findByRole("button", { name: "Weiter" }));

    expect(
      await screen.findByRole("heading", { name: "Bitte überprüfen Sie Ihre Angaben" }),
    ).toBeInTheDocument();
    const section = screen.getByRole("group", { name: "Verfahrensbeteiligte" });
    expect(
      within(section).getByText("Sie haben keine Verfahrensbeteiligten angegeben."),
    ).toBeVisible();
  });

  it("lists the people in the review", async () => {
    seedDraft(
      "A 1",
      [
        [5, 9, 10],
        [6, 9, 10],
      ],
      [{ ...personA, name: "Person A" }, personB, { ...personC, email: "person.c@example.com" }],
    );
    renderPage("/overview/new?entwurf=abc");

    await user().click(await screen.findByRole("button", { name: "Weiter" }));

    const section = await screen.findByRole("group", { name: "Verfahrensbeteiligte" });
    expect(
      within(section)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "person.a@example.com, Person A",
      "Person B",
      "person.c@example.com, SAFE-ID: DE.Example.c1",
    ]);
  });

  it("keeps a draft that only has a person when cancelling", async () => {
    seedDraft("", [], [personA]);
    renderPage("/overview/new?entwurf=abc");

    await user().click(await screen.findByRole("button", { name: "Abbrechen" }));

    expect(await screen.findByRole("heading", { name: "Übersicht" })).toBeInTheDocument();
    expect(drafts.has("abc")).toBe(true);
  });
});

describe("CreateTermin court", () => {
  it("does not show the court, nor a way to change it", async () => {
    renderPage();

    expect(await screen.findByRole("textbox", { name: "Aktenzeichen" })).toBeVisible();
    expect(screen.queryByText("Amtsgericht Biberach an der Riß")).not.toBeInTheDocument();
    expect(screen.queryByText("Gericht")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Gericht ändern" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Gericht" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("saves the judge's court with a new draft", async () => {
    renderPage();
    const typist = user();

    await typist.click(
      await screen.findByRole("button", { name: "Person mit E-Mail-Adresse hinzufügen" }),
    );
    await screen.findByRole("heading", { name: "Wie lautet die E-Mail-Adresse der Person?" });

    expect(drafts.get("abc")?.courtCode).toBe("B2402");
  });

  it("moves a draft of another court to the judge's court on the next save", async () => {
    seedDraft("A 1", [], [], 60, "D2000");
    renderPage("/overview/new?entwurf=abc");

    await user().click(
      await screen.findByRole("button", { name: "Person mit E-Mail-Adresse hinzufügen" }),
    );
    await screen.findByRole("heading", { name: "Wie lautet die E-Mail-Adresse der Person?" });

    expect(drafts.get("abc")?.courtCode).toBe("B2402");
  });

  it("says nothing about a missing court before the judge tries to go on", async () => {
    richter.court = null;
    renderPage();

    expect(await screen.findByRole("textbox", { name: "Aktenzeichen" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Kein Gericht zugeordnet")).not.toBeInTheDocument();
  });

  it("keeps a judge without a court from going on to the review", async () => {
    richter.court = null;
    seedDraft(
      "A 1",
      [
        [5, 9, 10],
        [6, 9, 10],
      ],
      [],
      60,
      null,
    );
    renderPage("/overview/new?entwurf=abc");

    await user().click(await screen.findByRole("button", { name: "Weiter" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Kein Gericht zugeordnet");
    expect(alert).toHaveTextContent(
      "Ihnen ist noch kein Gericht zugeordnet. Bitte wenden Sie sich an die Administration.",
    );
    expect(alert).toHaveClass("kern-alert--danger");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Geben Sie die Verhandlungsdaten an",
    );
  });

  it("names the court in the review", async () => {
    seedDraft("A 1", [
      [5, 9, 10],
      [6, 9, 10],
    ]);
    renderPage("/overview/new?entwurf=abc");

    await user().click(await screen.findByRole("button", { name: "Weiter" }));

    const section = await screen.findByRole("group", { name: "Verhandlungsdaten" });
    expect(within(section).getByText("Gericht")).toBeVisible();
    expect(within(section).getByText("Amtsgericht Biberach an der Riß")).toBeVisible();
  });
});

describe("CreateTermin form without the pilot feature for the minimum duration", () => {
  beforeEach(() => {
    pilot.minDuration = false;
  });

  it("does not ask for a minimum duration", async () => {
    renderPage();

    await screen.findByRole("textbox", { name: "Aktenzeichen" });
    expect(screen.queryByRole("textbox", { name: MIN_DURATION })).not.toBeInTheDocument();
  });

  it("keeps the minimum duration a draft already has", async () => {
    seedDraft(
      "A 1",
      [
        [5, 9, 11],
        [6, 9, 11],
      ],
      [],
      90,
    );
    renderPage("/overview/new?entwurf=abc");

    await user().click(
      await screen.findByRole("button", { name: "Person mit E-Mail-Adresse hinzufügen" }),
    );

    await screen.findByRole("heading", { name: "Wie lautet die E-Mail-Adresse der Person?" });
    expect(drafts.get("abc")!.minDurationMinutes).toBe(90);
  });
});

describe("CreateTermin slot page", () => {
  it("accepts a slot of any length while the draft has no minimum duration", async () => {
    seedDraft("A 1", [], [], null);
    renderPage("/overview/abc/zeitfenster/neu");
    await screen.findByRole("group", { name: "Datum" });
    expect(screen.queryByText(/Mindestdauer/)).not.toBeInTheDocument();

    await fillSlot("5", ["9", "0"], ["9", "1"]);
    await user().click(screen.getByRole("button", { name: "Speichern" }));

    await screen.findByRole("table", { name: "Zeitfenster" });
    expect(drafts.get("abc")!.slots).toHaveLength(1);
  });

  it("shows a missing slot as not found", async () => {
    seedDraft("A 1");
    renderPage("/overview/abc/zeitfenster/nope");

    expect(await screen.findByText("Unexpected Application Error!")).toBeInTheDocument();
  });
});

async function reviewStep() {
  seedDraft("574 C 65412/26", [
    [5, 9, 10],
    [6, 9, 10],
  ]);
  renderPage("/overview/new?entwurf=abc");
  await user().click(await screen.findByRole("button", { name: "Weiter" }));
  await screen.findByRole("heading", { name: "Bitte überprüfen Sie Ihre Angaben" });
}

const sections = () => [...document.querySelectorAll("details")];

describe("CreateTermin review step", () => {
  it("collapses and expands every section at once", async () => {
    await reviewStep();
    expect(sections().every((element) => element.open)).toBe(true);

    await user().click(screen.getByRole("button", { name: "Alle ausblenden" }));
    expect(sections().every((element) => !element.open)).toBe(true);

    await user().click(screen.getByRole("button", { name: "Alle einblenden" }));
    expect(sections().every((element) => element.open)).toBe(true);
  });

  it.each(["Zurück", "Bearbeiten Verhandlungsdaten", "Bearbeiten Zeitfenster"])(
    "%s returns to the form with the saved draft",
    async (name) => {
      await reviewStep();

      await user().click(screen.getByRole("button", { name }));

      expect(await screen.findByRole("textbox", { name: "Aktenzeichen" })).toHaveValue(
        "574 C 65412/26",
      );
      expect(rows()).toHaveLength(2);
    },
  );
});

const deadlineGroup = () => screen.getByRole("group", { name: "Rückmeldedatum" });

const part = (label: string) => within(deadlineGroup()).getByRole("textbox", { name: label });

const typeDeadline = async (day: string, month: string, year: string) => {
  const typist = user();
  for (const [label, value] of [
    ["Tag", day],
    ["Monat", month],
    ["Jahr", year],
  ] as const) {
    await typist.clear(part(label));
    if (value) await typist.type(part(label), value);
  }
};

describe("CreateTermin Rückmeldedatum", () => {
  const BEFORE_ALERT = "Ein Zeitfenster liegt vor dem Ende des Rückmeldedatums.";
  const BEFORE_NOTE =
    "Dieses Zeitfenster liegt vor dem Ende des Rückmeldedatums. Verfahrensbeteiligte haben möglicherweise noch nicht geantwortet.";
  // Seeded slots on 7 and 8 January 2099.
  const slotsOn7And8: Array<[number, number, number]> = [
    [7, 9, 10],
    [8, 9, 10],
  ];

  afterEach(() => {
    vi.useRealTimers();
  });

  it("proposes the working days of the judge from today on and says it ends at 23:59", async () => {
    // A Monday, which counts as the first of 3 working days: Wednesday.
    vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
    vi.setSystemTime(new Date("2026-12-07T10:00:00+01:00"));
    renderPage();

    expect(await screen.findByRole("heading", { level: 2, name: "Rückmeldedatum" })).toBeVisible();
    expect(part("Tag")).toHaveValue("09");
    expect(part("Monat")).toHaveValue("12");
    expect(part("Jahr")).toHaveValue("2026");
    expect(deadlineGroup()).toHaveAccessibleDescription(
      expect.stringContaining("Verfahrensbeteiligte können bis 23:59 Uhr an diesem Tag antworten."),
    );
    expect(screen.queryByText(/Das Rückmeldedatum ist/)).not.toBeInTheDocument();
  });

  it("proposes the number of working days the judge chose", async () => {
    vi.useFakeTimers({ toFake: ["Date", "Temporal"] });
    vi.setSystemTime(new Date("2026-12-07T10:00:00+01:00"));
    richter.workingDays = 1;
    renderPage();

    // 1 working day is today.
    await screen.findByRole("group", { name: "Rückmeldedatum" });
    expect(part("Tag")).toHaveValue("07");
  });

  it("shows the Rückmeldedatum saved with the draft instead of a proposal", async () => {
    seedDraft("A 1", [], [], 60, "B2402", "2098-12-29");
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("group", { name: "Rückmeldedatum" });
    expect(part("Tag")).toHaveValue("29");
    expect(part("Monat")).toHaveValue("12");
    expect(part("Jahr")).toHaveValue("2098");
  });

  it("points out a weekend, which is still allowed", async () => {
    seedDraft("A 1", [], [], 60, "B2402", "2098-12-27");
    renderPage("/overview/new?entwurf=abc");

    expect(await screen.findByText("Das Rückmeldedatum ist ein Samstag.")).toBeVisible();
    expect(deadlineGroup()).toHaveAccessibleDescription(
      expect.stringContaining("Das Rückmeldedatum ist ein Samstag."),
    );
    expect(screen.getByRole("button", { name: "Weiter" })).toBeEnabled();
  });

  it("names a holiday at the court", async () => {
    // Heilige Drei Könige is a holiday in Baden-Württemberg, where court B2402 is.
    seedDraft("A 1", [], [], 60, "B2402", "2099-01-06");
    renderPage("/overview/new?entwurf=abc");

    expect(
      await screen.findByText("Das Rückmeldedatum ist ein Feiertag: Heilige Drei Könige."),
    ).toBeVisible();
  });

  it("does not call the day a holiday in a Bundesland where it is a working day", async () => {
    richter.court = "F1101";
    seedDraft("A 1", [], [], 60, "F1101", "2099-01-06");
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("group", { name: "Rückmeldedatum" });
    expect(screen.queryByText(/Das Rückmeldedatum ist/)).not.toBeInTheDocument();
  });

  it("saves what was typed with the draft", async () => {
    renderPage();

    await screen.findByRole("group", { name: "Rückmeldedatum" });
    await typeDeadline("24", "12", "2099");
    await user().click(
      screen.getByRole("button", { name: "Person mit E-Mail-Adresse hinzufügen" }),
    );
    await screen.findByRole("heading", { name: "Wie lautet die E-Mail-Adresse der Person?" });

    expect(drafts.get("abc")?.responseDeadline).toEqual(Temporal.PlainDate.from("2099-12-24"));
  });

  it("asks for a Rückmeldedatum before going on, and keeps the empty field", async () => {
    seedDraft("A 1", slotsOn7And8);
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("group", { name: "Rückmeldedatum" });
    await typeDeadline("", "", "");
    await user().click(screen.getByRole("button", { name: "Weiter" }));

    expect(await screen.findByText("Geben Sie ein Rückmeldedatum an.")).toBeVisible();
    expect(part("Tag")).toHaveValue("");
    expect(deadlineGroup()).toHaveAccessibleDescription(
      expect.stringContaining("Geben Sie ein Rückmeldedatum an."),
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Geben Sie die Verhandlungsdaten an",
    );
  });

  it("refuses a day in the past and shows it again", async () => {
    seedDraft("A 1", slotsOn7And8);
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("group", { name: "Rückmeldedatum" });
    await typeDeadline("1", "1", "2020");
    await user().click(screen.getByRole("button", { name: "Weiter" }));

    expect(
      await screen.findByText("Das Rückmeldedatum darf nicht in der Vergangenheit liegen."),
    ).toBeVisible();
    expect(part("Jahr")).toHaveValue("2020");
  });

  it("refuses a date that does not exist, also when only saving the draft", async () => {
    seedDraft("A 1");
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("group", { name: "Rückmeldedatum" });
    await typeDeadline("31", "2", "2099");
    await user().click(screen.getByRole("button", { name: "Zeitfenster hinzufügen" }));

    expect(await screen.findByText("Geben Sie ein gültiges Datum an.")).toBeVisible();
    expect(part("Tag")).toHaveValue("31");
    // Nothing was saved, and the page of the slot was not opened.
    expect(drafts.get("abc")?.responseDeadline).toEqual(Temporal.PlainDate.from("2098-12-30"));
  });

  it("warns about time slots that start before the Rückmeldedatum ends", async () => {
    seedDraft("A 1", slotsOn7And8, [], 60, "B2402", "2099-01-07");
    renderPage("/overview/new?entwurf=abc");

    expect(await screen.findByRole("alert")).toHaveTextContent(BEFORE_ALERT);
    const [before, after] = rows();
    expect(before).toHaveTextContent(BEFORE_NOTE);
    expect(after).not.toHaveTextContent("Rückmeldedatum");
    // It is a warning: the draft can be continued.
    expect(screen.getByRole("button", { name: "Weiter" })).toBeEnabled();
  });

  it("counts the time slots before the Rückmeldedatum ends", async () => {
    seedDraft("A 1", slotsOn7And8, [], 60, "B2402", "2099-01-08");
    renderPage("/overview/new?entwurf=abc");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "2 Zeitfenster liegen vor dem Ende des Rückmeldedatums.",
    );
  });

  it("has no warning when every slot comes after the Rückmeldedatum", async () => {
    seedDraft("A 1", slotsOn7And8);
    renderPage("/overview/new?entwurf=abc");

    await screen.findByRole("table", { name: "Zeitfenster" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(BEFORE_NOTE)).not.toBeInTheDocument();
  });

  it("shows the Rückmeldedatum in the review", async () => {
    await reviewStep();

    const section = screen.getByRole("group", { name: "Verhandlungsdaten" });
    expect(within(section).getByText("Rückmeldung spätestens am")).toBeVisible();
    expect(within(section).getByText("Dienstag, 30. Dezember 2098, 23:59 Uhr")).toBeVisible();
    expect(screen.queryByText(BEFORE_NOTE)).not.toBeInTheDocument();
  });

  it("warns in the review about slots before the Rückmeldedatum ends", async () => {
    seedDraft("A 1", slotsOn7And8, [], 60, "B2402", "2099-01-07");
    renderPage("/overview/new?entwurf=abc");
    await user().click(await screen.findByRole("button", { name: "Weiter" }));

    await screen.findByRole("heading", { name: "Bitte überprüfen Sie Ihre Angaben" });
    expect(screen.getByRole("alert")).toHaveTextContent(BEFORE_ALERT);
    expect(screen.getAllByText(BEFORE_NOTE)).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Terminanfrage erstellen" })).toBeEnabled();
  });
});
