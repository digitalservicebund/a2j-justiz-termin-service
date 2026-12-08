import { describe, expect, it } from "vitest";

import {
  contactField,
  MAX_PARTICIPANTS,
  parseParticipantForm,
  participantMessages,
  validateParticipant,
} from "./participant.schema";

// Obviously fake, but of the shape the ERV accepts.
const SAFE_ID = "DE.Example.00000000-0000-4000-8000-000000000001.00a1";

const email = (contact: string, name = "") => validateParticipant("e-mail", { contact, name });
const safeId = (contact: string, name = "") => validateParticipant("safe-id", { contact, name });

function errorsOf(result: ReturnType<typeof validateParticipant>) {
  if (result.success) throw new Error("expected validation to fail");
  return result.errors;
}

describe("validateParticipant with an e-mail address", () => {
  it("accepts an address without a name", () => {
    expect(email("person.a@example.com")).toEqual({
      success: true,
      value: { email: "person.a@example.com", name: null },
    });
  });

  it("trims both and stores the address in lower case", () => {
    expect(email("  Person.A@Example.COM ", "  Person A  ")).toEqual({
      success: true,
      value: { email: "person.a@example.com", name: "Person A" },
    });
  });

  it("asks for the address when there is none, also next to a name", () => {
    expect(errorsOf(email(""))).toEqual({ contact: "Geben Sie eine E-Mail-Adresse an." });
    expect(errorsOf(email("   ", "Person A"))).toEqual({
      contact: participantMessages.emailRequired,
    });
  });

  it.each(["person", "person@", "@example.com", "person a@example.com", "person@example"])(
    "rejects %s",
    (address) => {
      expect(errorsOf(email(address, "Person A"))).toEqual({
        contact: "Geben Sie eine gültige E-Mail-Adresse an.",
      });
    },
  );

  it("rejects an address or a name that is too long, both at once", () => {
    expect(errorsOf(email(`${"a".repeat(250)}@example.com`, "A".repeat(101)))).toEqual({
      contact: participantMessages.emailTooLong,
      name: participantMessages.nameTooLong,
    });
  });
});

describe("validateParticipant with a SAFE-ID", () => {
  it("accepts a SAFE-ID without a name", () => {
    expect(safeId(SAFE_ID)).toEqual({ success: true, value: { safeId: SAFE_ID, name: null } });
  });

  it("trims the SAFE-ID and the name but keeps the case", () => {
    const upper = "DE.Example.00000000-0000-4000-8000-00000000000A.00A1";
    expect(safeId(`  ${upper}  `, " Person A ")).toEqual({
      success: true,
      value: { safeId: upper, name: "Person A" },
    });
  });

  it("asks for the SAFE-ID when there is none, also next to a name", () => {
    expect(errorsOf(safeId(""))).toEqual({ contact: "Geben Sie eine SAFE-ID an." });
    expect(errorsOf(safeId("   ", "Person A"))).toEqual({
      contact: participantMessages.safeIdRequired,
    });
  });

  it.each([
    "DE.Example.a1",
    "person.a@example.com",
    "Example.00000000-0000-4000-8000-000000000001.00a1",
    `${SAFE_ID}.x`,
  ])("rejects %s, which the ERV would not accept", (value) => {
    expect(errorsOf(safeId(value))).toEqual({ contact: "Geben Sie eine gültige SAFE-ID an." });
  });

  it("names the length before the shape of a SAFE-ID that is too long", () => {
    expect(errorsOf(safeId("a".repeat(256), "A".repeat(101)))).toEqual({
      contact: participantMessages.safeIdTooLong,
      name: participantMessages.nameTooLong,
    });
  });
});

it("states the maximum in the message about too many people", () => {
  expect(participantMessages.tooManyParticipants).toContain(String(MAX_PARTICIPANTS));
});

// A form with every field, as a hand-made submission could send it.
function form() {
  const data = new FormData();
  data.set("email", "person.a@example.com");
  data.set("safeId", SAFE_ID);
  data.set("name", "Person A");
  data.set("other", "x");
  return data;
}

describe("parseParticipantForm", () => {
  it("reads only the field of the way to reach the person, and the name", () => {
    expect(parseParticipantForm(form(), "e-mail")).toEqual({
      contact: "person.a@example.com",
      name: "Person A",
    });
    expect(parseParticipantForm(form(), "safe-id")).toEqual({ contact: SAFE_ID, name: "Person A" });
  });

  it("falls back to empty fields, and ignores file uploads", () => {
    expect(parseParticipantForm(new FormData(), "e-mail")).toEqual({ contact: "", name: "" });
    const data = new FormData();
    data.set("safeId", new File(["x"], "x.txt"));
    expect(parseParticipantForm(data, "safe-id")).toEqual({ contact: "", name: "" });
  });

  it("names the field of each way", () => {
    expect(contactField("e-mail")).toBe("email");
    expect(contactField("safe-id")).toBe("safeId");
  });
});
