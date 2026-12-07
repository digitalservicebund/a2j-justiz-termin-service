// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callAction } from "~tests/route";

import { getAppointment } from "~/adapters/appointments/appointments.server";
import {
  addDraftParticipant,
  listParticipants,
  updateDraftParticipant,
} from "~/adapters/appointments/participants.server";
import { requireRole } from "~/adapters/session/session";
import type { AuthUser } from "~/core/domain/user";

import { action, loader } from "./participant";
import { MAX_PARTICIPANTS } from "./participant.schema";

vi.mock("~/adapters/session/session", () => ({ requireRole: vi.fn() }));
vi.mock("~/adapters/appointments/appointments.server", () => ({ getAppointment: vi.fn() }));
vi.mock("~/adapters/appointments/participants.server", () => ({
  addDraftParticipant: vi.fn(),
  listParticipants: vi.fn(),
  updateDraftParticipant: vi.fn(),
}));
vi.mock("~/database/database", () => ({ getDb: () => ({ db: true }) }));

const judge: AuthUser = {
  id: "1",
  name: "Judge A",
  email: "judge.a@example.com",
  roles: ["richter"],
};

const draft = (status: "draft" | "open" = "draft") => ({
  id: "d1",
  status,
  aktenzeichen: "A 1",
  slots: [],
});

// Obviously fake SAFE-IDs of the shape the ERV accepts.
const safeIdC = "DE.Example.00000000-0000-4000-8000-00000000000c.000c";
const safeIdD = "DE.Example.00000000-0000-4000-8000-00000000000d.000d";
const safeIdE = "DE.Example.00000000-0000-4000-8000-00000000000e.000e";

const people = [
  { id: "p1", email: "person.a@example.com", safeId: null, name: null },
  // Added before each page asked for one way to reach a person.
  { id: "p2", email: null, safeId: null, name: "Person B" },
  { id: "p3", email: null, safeId: safeIdC, name: null },
  { id: "p4", email: "person.d@example.com", safeId: safeIdD, name: "Person D" },
];

const url = (id: string, search = "") =>
  `http://localhost/overview/d1/verfahrensbeteiligte/${id}${search}`;
const NEW_SAFE_ID = "?mit=safe-id";
const NEW_EMAIL = "?mit=e-mail";

const post = (id: string, body: Record<string, string>, search = "") => ({
  request: new Request(url(id, search), { method: "POST", body: new URLSearchParams(body) }),
  params: { appointmentId: "d1", participantId: id },
});

const get = (id: string, search = "") => ({
  request: new Request(url(id, search)),
  params: { appointmentId: "d1", participantId: id },
});

describe("create-termin participant route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRole).mockResolvedValue(judge);
    vi.mocked(getAppointment).mockResolvedValue(draft());
    vi.mocked(listParticipants).mockResolvedValue(people);
    vi.mocked(addDraftParticipant).mockResolvedValue(true);
    vi.mocked(updateDraftParticipant).mockResolvedValue(true);
  });

  describe("access control", () => {
    it("requires the richter role to load and to submit", async () => {
      const forbidden = new Response("Forbidden", { status: 403 });
      vi.mocked(requireRole).mockRejectedValue(forbidden);

      await expect(loader(get("neu", NEW_EMAIL))).rejects.toBe(forbidden);
      const submission = post("neu", { email: "person.c@example.com" }, NEW_EMAIL);
      const formData = vi.spyOn(submission.request, "formData");
      await expect(action(submission)).rejects.toBe(forbidden);
      expect(formData).not.toHaveBeenCalled();
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });

    it("answers 404 for a draft that does not exist or is someone else's", async () => {
      vi.mocked(getAppointment).mockResolvedValue(undefined);

      await expect(loader(get("neu", NEW_EMAIL))).rejects.toMatchObject({ init: { status: 404 } });
      await expect(
        action(post("neu", { email: "person.c@example.com" }, NEW_EMAIL)),
      ).rejects.toMatchObject({ init: { status: 404 } });
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });

    it("leaves a published appointment alone", async () => {
      vi.mocked(getAppointment).mockResolvedValue(draft("open"));

      await expect(loader(get("neu", NEW_EMAIL))).rejects.toMatchObject({ status: 302 });
      await expect(
        action(post("neu", { email: "person.c@example.com" }, NEW_EMAIL)),
      ).rejects.toMatchObject({ status: 302 });
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });
  });

  describe("loading", () => {
    it("starts a new person empty, asking for the way in the URL, and links back", async () => {
      expect(await loader(get("neu", NEW_SAFE_ID))).toMatchObject({
        cancelHref: "/overview/new?entwurf=d1",
        method: "safe-id",
        values: { contact: "", name: "" },
      });
      expect(await loader(get("neu", NEW_EMAIL))).toMatchObject({
        method: "e-mail",
        values: { contact: "", name: "" },
      });
    });

    it.each([
      ["without a way", ""],
      ["with an unknown way", "?mit=fax"],
      ["with an empty way", "?mit="],
    ])("answers 404 for a new person %s", async (_case, search) => {
      await expect(loader(get("neu", search))).rejects.toMatchObject({ init: { status: 404 } });
      await expect(
        action(post("neu", { email: "person.c@example.com" }, search)),
      ).rejects.toMatchObject({ init: { status: 404 } });
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });

    it("opens a person with an address on the page for the address", async () => {
      expect(await loader(get("p1"))).toMatchObject({
        method: "e-mail",
        values: { contact: "person.a@example.com", name: "" },
      });
    });

    it("opens a person with a SAFE-ID on the page for the SAFE-ID", async () => {
      expect(await loader(get("p3"))).toMatchObject({
        method: "safe-id",
        values: { contact: safeIdC, name: "" },
      });
    });

    it("opens a person with both on the page for the SAFE-ID", async () => {
      expect(await loader(get("p4"))).toMatchObject({
        method: "safe-id",
        values: { contact: safeIdD, name: "Person D" },
      });
    });

    it("opens a person with only a name on the page for the address, which is empty", async () => {
      expect(await loader(get("p2"))).toMatchObject({
        method: "e-mail",
        values: { contact: "", name: "Person B" },
      });
    });

    it("ignores the way in the URL for an existing person", async () => {
      expect(await loader(get("p1", NEW_SAFE_ID))).toMatchObject({ method: "e-mail" });
    });

    it("answers 404 for a person that is not in the draft", async () => {
      await expect(loader(get("nope"))).rejects.toMatchObject({ init: { status: 404 } });
    });
  });

  describe("saving a new person with an e-mail address", () => {
    it("adds the person and returns to the form", async () => {
      const response = await callAction(
        action,
        post("neu", { email: " Person.C@Example.com ", name: " Person C " }, NEW_EMAIL),
      );

      expect(addDraftParticipant).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        email: "person.c@example.com",
        name: "Person C",
      });
      expect(response.location).toBe("/overview/new?entwurf=d1");
    });

    it("ignores a SAFE-ID sent along", async () => {
      await action(post("neu", { email: "person.c@example.com", safeId: safeIdE }, NEW_EMAIL));

      expect(addDraftParticipant).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        email: "person.c@example.com",
        name: null,
      });
    });

    it("lets several people share an e-mail address or a name", async () => {
      const response = await callAction(
        action,
        post("neu", { email: "person.a@example.com", name: "Person B" }, NEW_EMAIL),
      );

      expect(response.location).toBe("/overview/new?entwurf=d1");
      expect(addDraftParticipant).toHaveBeenCalledOnce();
    });

    it("answers 400 with the problem and what was typed, saving nothing", async () => {
      const response = await callAction(
        action,
        post("neu", { email: "nope", name: "Person C" }, NEW_EMAIL),
      );

      expect(response).toMatchObject({
        status: 400,
        data: {
          values: { contact: "nope", name: "Person C" },
          errors: { contact: "Geben Sie eine gültige E-Mail-Adresse an." },
        },
      });
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });

    it("asks for the address when there is only a name", async () => {
      const response = await callAction(action, post("neu", { name: "Person C" }, NEW_EMAIL));

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { contact: "Geben Sie eine E-Mail-Adresse an." } },
      });
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });
  });

  describe("saving a new person with a SAFE-ID", () => {
    it("adds the person and returns to the form", async () => {
      const response = await callAction(
        action,
        post("neu", { safeId: ` ${safeIdE} `, name: " Person E " }, NEW_SAFE_ID),
      );

      expect(addDraftParticipant).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        safeId: safeIdE,
        name: "Person E",
      });
      expect(response.location).toBe("/overview/new?entwurf=d1");
    });

    it("ignores an e-mail address sent along", async () => {
      await action(post("neu", { safeId: safeIdE, email: "person.e@example.com" }, NEW_SAFE_ID));

      expect(addDraftParticipant).toHaveBeenCalledWith({ db: true }, "1", "d1", {
        safeId: safeIdE,
        name: null,
      });
    });

    it("asks for the SAFE-ID when there is none", async () => {
      const response = await callAction(action, post("neu", { name: "Person E" }, NEW_SAFE_ID));

      expect(response).toMatchObject({
        status: 400,
        data: {
          values: { contact: "", name: "Person E" },
          errors: { contact: "Geben Sie eine SAFE-ID an." },
        },
      });
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });

    it("rejects a SAFE-ID that the ERV would not accept", async () => {
      const response = await callAction(
        action,
        post("neu", { safeId: "DE.Example.a1" }, NEW_SAFE_ID),
      );

      expect(response).toMatchObject({
        status: 400,
        data: {
          values: { contact: "DE.Example.a1", name: "" },
          errors: { contact: "Geben Sie eine gültige SAFE-ID an." },
        },
      });
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });

    it("rejects a SAFE-ID that is too long, keeping what was typed", async () => {
      const safeId = "a".repeat(256);
      const response = await callAction(action, post("neu", { safeId }, NEW_SAFE_ID));

      expect(response).toMatchObject({
        status: 400,
        data: {
          values: { contact: safeId, name: "" },
          errors: { contact: "Die SAFE-ID darf höchstens 255 Zeichen lang sein." },
        },
      });
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });
  });

  describe("the maximum", () => {
    beforeEach(() => {
      vi.mocked(listParticipants).mockResolvedValue(
        Array.from({ length: MAX_PARTICIPANTS }, (_, index) => ({
          id: `p${index}`,
          email: `person.${index}@example.com`,
          safeId: null,
          name: null,
        })),
      );
    });

    it.each([
      [NEW_EMAIL, { email: "person.z@example.com" }],
      [NEW_SAFE_ID, { safeId: safeIdE }],
    ])("refuses a new person beyond it (%s)", async (search, body) => {
      const response = await callAction(action, post("neu", body, search));

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { contact: `Sie können höchstens ${MAX_PARTICIPANTS} Personen angeben.` } },
      });
      expect(addDraftParticipant).not.toHaveBeenCalled();
    });

    it("still lets a person be changed", async () => {
      await callAction(action, post("p0", { email: "person.z@example.com" }));

      expect(updateDraftParticipant).toHaveBeenCalledOnce();
    });
  });

  it("answers 404 when the draft vanished while saving", async () => {
    vi.mocked(addDraftParticipant).mockResolvedValue(false);

    await expect(
      action(post("neu", { email: "person.c@example.com" }, NEW_EMAIL)),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });

  describe("saving an existing person", () => {
    it("changes the address and the name of a person with an address", async () => {
      const response = await callAction(
        action,
        post("p1", { email: "Person.Z@example.com", name: "Person Z" }),
      );

      expect(updateDraftParticipant).toHaveBeenCalledWith({ db: true }, "1", "d1", "p1", {
        email: "person.z@example.com",
        name: "Person Z",
      });
      expect(addDraftParticipant).not.toHaveBeenCalled();
      expect(response.location).toBe("/overview/new?entwurf=d1");
    });

    it("changes the SAFE-ID and the name of a person with a SAFE-ID", async () => {
      await action(post("p3", { safeId: safeIdE, name: "Person C" }));

      expect(updateDraftParticipant).toHaveBeenCalledWith({ db: true }, "1", "d1", "p3", {
        safeId: safeIdE,
        name: "Person C",
      });
    });

    it("changes only the SAFE-ID and the name of a person with both", async () => {
      await action(post("p4", { safeId: safeIdE, email: "person.z@example.com", name: "" }));

      expect(updateDraftParticipant).toHaveBeenCalledWith({ db: true }, "1", "d1", "p4", {
        safeId: safeIdE,
        name: null,
      });
    });

    it("asks a person with only a name for an address", async () => {
      const response = await callAction(action, post("p2", { name: "Person B" }));

      expect(response).toMatchObject({
        status: 400,
        data: { errors: { contact: "Geben Sie eine E-Mail-Adresse an." } },
      });
      expect(updateDraftParticipant).not.toHaveBeenCalled();

      await action(post("p2", { email: "person.b@example.com", name: "Person B" }));
      expect(updateDraftParticipant).toHaveBeenCalledWith({ db: true }, "1", "d1", "p2", {
        email: "person.b@example.com",
        name: "Person B",
      });
    });

    it("answers 404 for a person that is not in the draft", async () => {
      await expect(action(post("nope", { email: "person.c@example.com" }))).rejects.toMatchObject({
        init: { status: 404 },
      });
      expect(updateDraftParticipant).not.toHaveBeenCalled();
    });

    it("answers 404 when the person vanished while saving", async () => {
      vi.mocked(updateDraftParticipant).mockResolvedValue(false);

      await expect(action(post("p1", { email: "person.c@example.com" }))).rejects.toMatchObject({
        init: { status: 404 },
      });
    });
  });
});
