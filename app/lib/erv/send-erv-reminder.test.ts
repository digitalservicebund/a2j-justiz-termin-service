// @vitest-environment node
import { extractText, getDocumentProxy } from "unpdf";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";
import { xjustizErrors } from "~tests/xjustiz";

import {
  type ErvVersandClient,
  ErvVersandUnroutableError,
} from "../infra/erv-versand/erv-versand-client.ts";
import { log, logAudit } from "../infra/logging.ts";
import { sendErvReminder } from "./send-erv-reminder.ts";

vi.mock("../infra/logging.ts", async () => (await import("~tests/logging")).loggingMock());

const SAFE_ID = "DE.Example.00000000-0000-4000-8000-000000000001.0001";
const SURVEY_URL = "http://localhost:3000/verhandlungstermin-finder/anfrage/tok-p1";
const reminder = {
  appointmentId: "a1",
  participantId: "p1",
  safeId: SAFE_ID,
  name: "Person A",
  aktenzeichen: "574 C 7/26",
  // Amtsgericht Biberach an der Riß
  courtCode: "B2402",
  responseDeadline: Temporal.PlainDate.from("2026-11-30"),
  token: "tok-p1",
  correlationId: "c1",
  now: Temporal.Instant.from("2026-11-30T05:00:00Z"),
};

const client = {
  sendEgvpMessage: vi.fn<ErvVersandClient["sendEgvpMessage"]>(),
  sendEgvpExampleMessage: vi.fn(),
  close: vi.fn(async () => {}),
};

const decode = (content: string | undefined) => Buffer.from(content ?? "", "base64");

function sent() {
  const [{ receiver, xjustizMessage, attachments }, correlationId] =
    client.sendEgvpMessage.mock.calls[0]!;
  return {
    receiver,
    correlationId,
    xml: decode(xjustizMessage.content).toString("utf8"),
    attachments: (attachments ?? []).map(({ name, content }) => ({
      name,
      content: decode(content),
    })),
  };
}

const elements = (xml: string, element: string) =>
  [...xml.matchAll(new RegExp(`<tns:${element}[^>]*>([^<]*)</tns:${element}>`, "g"))].map(
    ([, value]) => value,
  );

const ids = { appointmentId: "a1", participantId: "p1", correlationId: "c1" };
const logged = () => allLogged(log, logAudit);

beforeEach(() => {
  vi.stubEnv("BASE_URL", "http://localhost:3000");
  client.sendEgvpMessage.mockResolvedValue();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("sendErvReminder", () => {
  it("hands the SAFE-ID a valid XJustiz message with the reminder's short title over", async () => {
    expect(await sendErvReminder(client, reminder)).toBe(true);

    const { receiver, correlationId, xml } = sent();
    expect(receiver).toBe(SAFE_ID);
    expect(correlationId).toBe("c1");
    expect(await xjustizErrors(xml)).toEqual([]);
    expect(xml).toContain('<tns:gericht listVersionID="3.8"><code>B2402</code></tns:gericht>');
    expect(elements(xml, "kurzrubrum")).toEqual([
      "Erinnerung: Terminanfrage zum Aktenzeichen 574 C 7/26",
    ]);
    expect(elements(xml, "erstellungszeitpunkt")).toEqual(["2026-11-30T05:00:00.000Z"]);
  });

  it("attaches a reminder PDF named Nachrichtentext.pdf with the personal survey link", async () => {
    await sendErvReminder(client, reminder);

    const { xml, attachments } = sent();
    expect(elements(xml, "dateiname")).toEqual(["Nachrichtentext.pdf"]);
    expect(attachments).toHaveLength(1);
    expect(attachments[0]!.name).toBe("Nachrichtentext.pdf");

    const doc = await getDocumentProxy(new Uint8Array(attachments[0]!.content));
    const { text } = await extractText(doc, { mergePages: true });
    const flat = text.replaceAll(/\s+/g, " ");
    expect(flat).toContain("Geben Sie spätestens noch heute Ihre Verfügbarkeiten an");
    expect(flat).toContain("Aktenzeichen: 574 C 7/26");
    expect(flat).not.toContain("Vorgeschlagene Zeitfenster");
    expect(flat.replaceAll(" ", "")).toContain(SURVEY_URL);
  });

  it("addresses a guest without a name by the SAFE-ID", async () => {
    await sendErvReminder(client, { ...reminder, name: null });

    expect(elements(sent().xml, "sonstige")).toEqual([SAFE_ID]);
  });

  it("audits the hand-over as pending, by the system, with ids only", async () => {
    await sendErvReminder(client, reminder);

    expect(logAudit).toHaveBeenCalledExactlyOnceWith("erv.sent", {
      actorId: "system",
      kind: "deadline-reminder",
      ...ids,
      status: "pending",
    });
  });

  it("logs the hand-over by ids and correlation ID only", async () => {
    await sendErvReminder(client, reminder);

    expect(vi.mocked(log.info).mock.calls).toEqual([
      [ids, "ERV reminder handing over"],
      [ids, "ERV reminder handed over"],
    ]);
    expect(logged()).not.toContain(SAFE_ID);
    expect(logged()).not.toContain("tok-p1");
    expect(logged()).not.toContain(SURVEY_URL);
  });

  it("hands nothing over for a value that is not a SAFE-ID", async () => {
    expect(await sendErvReminder(client, { ...reminder, safeId: "DE.Example.1" })).toBe(false);

    expect(client.sendEgvpMessage).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledWith(ids, "ERV reminder not sent: not a SAFE-ID");
    expect(logAudit).toHaveBeenCalledExactlyOnceWith(
      "erv.sent",
      expect.objectContaining({ kind: "deadline-reminder", status: "failed" }),
    );
    expect(logged()).not.toContain("DE.Example.1");
  });

  it("returns false, logs and audits a failure when the broker rejects the request", async () => {
    const nacked = new Error("nacked");
    client.sendEgvpMessage.mockRejectedValue(nacked);

    expect(await sendErvReminder(client, reminder)).toBe(false);

    expect(log.error).toHaveBeenCalledWith({ ...ids, err: nacked }, "ERV reminder not sent");
    expect(log.info).not.toHaveBeenCalledWith(ids, "ERV reminder handed over");
    expect(logAudit).toHaveBeenCalledExactlyOnceWith("erv.sent", {
      actorId: "system",
      kind: "deadline-reminder",
      ...ids,
      status: "failed",
    });
    expect(logged()).not.toContain(SAFE_ID);
  });

  it("returns false when the broker returns the request as unroutable", async () => {
    const unroutable = new ErvVersandUnroutableError(312, "NO_ROUTE");
    client.sendEgvpMessage.mockRejectedValue(unroutable);

    expect(await sendErvReminder(client, reminder)).toBe(false);

    expect(log.error).toHaveBeenCalledWith({ ...ids, err: unroutable }, "ERV reminder not sent");
  });

  it("hands nothing over without the base URL for the survey link", async () => {
    vi.stubEnv("BASE_URL", "");

    expect(await sendErvReminder(client, reminder)).toBe(false);

    expect(client.sendEgvpMessage).not.toHaveBeenCalled();
    expect(logAudit).toHaveBeenCalledExactlyOnceWith(
      "erv.sent",
      expect.objectContaining({ status: "failed" }),
    );
  });
});
