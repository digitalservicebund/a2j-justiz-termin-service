// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { allLogged } from "~tests/logging";

import { log } from "../logging.ts";
import {
  type AmqpChannel,
  type AmqpMessage,
  type AmqpReturnedMessage,
  createErvVersandClient,
  type ErvVersandReply,
  ErvVersandUnroutableError,
  MESSAGE_TYPES,
} from "./erv-versand-client.ts";
import { PAYLOAD_INVALID_TYPE, RECEIVER_UNKNOWN_TYPE } from "./erv-versand-messages.ts";

vi.mock("../logging.ts", async () => (await import("~tests/logging")).loggingMock());

const RECEIVER = "DE.Justiz.71051095-c471-46e3-1760-56d2229c3bb2.a740";
const egvpMessage = { receiver: RECEIVER, xjustizMessage: { content: "PHhtbC8+" } } as const;

const NO_ROUTE = {
  replyCode: 312,
  replyText: "NO_ROUTE",
  exchange: "requests",
  routingKey: "",
};

// An in-memory AMQP confirm channel: records what the client publishes and lets a test deliver
// replies and return requests.
function fakeChannel() {
  let onMessage: ((message: AmqpMessage | null) => void) | undefined;
  let onReturn: ((message: AmqpReturnedMessage) => void) | undefined;
  const channel = {
    publish: vi.fn<AmqpChannel["publish"]>(() => true),
    waitForConfirms: vi.fn<AmqpChannel["waitForConfirms"]>(async () => {}),
    on: vi.fn<AmqpChannel["on"]>((_event, listener) => {
      onReturn = listener;
    }),
    consume: vi.fn<AmqpChannel["consume"]>(async (_queue, handler) => {
      onMessage = handler;
      return { consumerTag: "consumer-1" };
    }),
    cancel: vi.fn<AmqpChannel["cancel"]>(async () => undefined),
    ack: vi.fn<AmqpChannel["ack"]>(),
    nack: vi.fn<AmqpChannel["nack"]>(),
  };

  function deliver(
    properties: AmqpMessage["properties"],
    content: string | object,
    redelivered = false,
  ): AmqpMessage {
    const message = {
      content: Buffer.from(typeof content === "string" ? content : JSON.stringify(content)),
      fields: { redelivered },
      properties,
    };
    onMessage!(message);
    return message;
  }

  // Like the broker with an unroutable mandatory request: basic.return comes before basic.ack, so
  // amqplib emits `return` before the confirm resolves.
  function returnBeforeConfirm(correlationId: string, fields = NO_ROUTE) {
    channel.waitForConfirms.mockImplementationOnce(async () => {
      onReturn!({ fields, properties: { correlationId } });
    });
  }

  return {
    channel,
    deliver,
    returnBeforeConfirm,
    returnRequest: (message: AmqpReturnedMessage) => onReturn!(message),
    cancelByBroker: () => onMessage!(null),
  };
}

async function setUp(onReply = vi.fn<(reply: ErvVersandReply) => Promise<void>>(async () => {})) {
  const fake = fakeChannel();
  const onCancel = vi.fn();
  const client = await createErvVersandClient({
    channel: fake.channel,
    userId: "jts",
    onReply,
    onCancel,
  });
  return { ...fake, client, onReply, onCancel };
}

async function sendOnly() {
  const fake = fakeChannel();
  const client = await createErvVersandClient({ channel: fake.channel, userId: "jts" });
  return { ...fake, client };
}

// A promise the test resolves when it wants to.
function deferred() {
  let resolve: (() => void) | undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve: () => resolve?.() };
}

// Lets the promise callbacks of a delivered reply run.
const settle = () => new Promise((resolve) => setImmediate(resolve));

afterEach(() => {
  vi.clearAllMocks();
});

describe("createErvVersandClient", () => {
  it("consumes its own reply queue with manual acknowledgement", async () => {
    const { channel } = await setUp();

    expect(channel.consume).toHaveBeenCalledOnce();
    expect(channel.consume).toHaveBeenCalledWith("replies.jts", expect.any(Function), {
      noAck: false,
    });
  });

  it("listens for requests the broker returns", async () => {
    const { channel } = await setUp();

    expect(channel.on).toHaveBeenCalledWith("return", expect.any(Function));
  });

  it("publishes a request with the given correlation ID as native AMQP properties", async () => {
    const { client, channel } = await setUp();

    await client.sendEgvpMessage(egvpMessage, "c1");

    const [exchange, routingKey, content, properties] = channel.publish.mock.lastCall!;
    expect(exchange).toBe("requests");
    expect(routingKey).toBe("");
    expect(JSON.parse(content.toString("utf8"))).toEqual(egvpMessage);
    expect(properties).toEqual({
      correlationId: "c1",
      userId: "jts",
      type: MESSAGE_TYPES.sendEgvpMessage,
      contentType: "application/json",
      persistent: true,
      mandatory: true,
    });
  });

  it("publishes to the requests exchange with an empty routing key, which the broker routes", async () => {
    const { client, channel } = await setUp();

    await client.sendEgvpExampleMessage(egvpMessage, "c1");

    expect(channel.publish.mock.lastCall!.slice(0, 2)).toEqual(["requests", ""]);
  });

  it("logs the request before publishing it, without its content", async () => {
    const { client, channel } = await setUp();

    await client.sendEgvpMessage(egvpMessage, "c1");

    const content = channel.publish.mock.lastCall![2];
    expect(log.info).toHaveBeenCalledWith(
      {
        correlationId: "c1",
        messageType: MESSAGE_TYPES.sendEgvpMessage,
        exchange: "requests",
        routingKey: "",
        bytes: content.byteLength,
      },
      "ERV Versand request publishing",
    );
    expect(allLogged(log)).not.toContain(RECEIVER);
    expect(allLogged(log)).not.toContain("PHhtbC8+");
  });

  it("logs how long the broker took to confirm the request", async () => {
    const { client } = await setUp();

    await client.sendEgvpMessage(egvpMessage, "c1");

    expect(log.info).toHaveBeenCalledWith(
      { correlationId: "c1", confirmMs: expect.any(Number) },
      "ERV Versand request confirmed by the broker",
    );
  });

  it("rejects a request the broker returned as unroutable, and logs the return", async () => {
    const { client, returnBeforeConfirm } = await setUp();
    returnBeforeConfirm("c1");

    const sending = client.sendEgvpMessage(egvpMessage, "c1");

    await expect(sending).rejects.toThrow(ErvVersandUnroutableError);
    await expect(sending).rejects.toMatchObject({ replyCode: 312, replyText: "NO_ROUTE" });
    expect(log.error).toHaveBeenCalledWith(
      {
        correlationId: "c1",
        replyCode: 312,
        replyText: "NO_ROUTE",
        exchange: "requests",
        routingKey: "",
      },
      "ERV Versand request returned as unroutable",
    );
  });

  it("fails only the request that was returned", async () => {
    const { client, returnBeforeConfirm } = await setUp();
    returnBeforeConfirm("c1");
    await expect(client.sendEgvpMessage(egvpMessage, "c1")).rejects.toThrow(
      ErvVersandUnroutableError,
    );

    returnBeforeConfirm("other");
    await expect(client.sendEgvpMessage(egvpMessage, "c2")).resolves.toBeUndefined();
    // The return of c1 was not kept: sending with the same correlation ID again succeeds.
    await expect(client.sendEgvpMessage(egvpMessage, "c1")).resolves.toBeUndefined();
  });

  it("logs a return that belongs to no pending request", async () => {
    const { returnRequest } = await setUp();

    returnRequest({ fields: NO_ROUTE, properties: {} });

    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: undefined, replyCode: 312 }),
      "ERV Versand request returned as unroutable",
    );
  });

  it("sends the example message with its own message type", async () => {
    const { client, channel } = await setUp();

    await client.sendEgvpExampleMessage({ receiver: RECEIVER }, "c2");

    expect(channel.publish.mock.lastCall![3]).toMatchObject({
      correlationId: "c2",
      type: MESSAGE_TYPES.sendEgvpExampleMessage,
    });
  });

  it("resolves only once the broker confirmed the request", async () => {
    const { client, channel } = await setUp();
    const confirmation = deferred();
    channel.waitForConfirms.mockReturnValue(confirmation.promise);
    const resolved = vi.fn();

    const sending = client.sendEgvpMessage(egvpMessage, "c1").then(resolved);
    await settle();
    expect(resolved).not.toHaveBeenCalled();

    confirmation.resolve();
    await sending;
    expect(resolved).toHaveBeenCalledOnce();
  });

  it("rejects when the broker does not confirm the request", async () => {
    const { client, channel } = await setUp();
    channel.waitForConfirms.mockRejectedValue(new Error("nacked"));

    await expect(client.sendEgvpMessage(egvpMessage, "c1")).rejects.toThrow("nacked");
  });

  it("hands a sent reply to onReply, then acknowledges it", async () => {
    const { channel, deliver, onReply } = await setUp();

    const message = deliver({ correlationId: "c1", type: MESSAGE_TYPES.egvpMessageSent }, {});
    await settle();

    expect(onReply).toHaveBeenCalledWith({
      correlationId: "c1",
      messageType: MESSAGE_TYPES.egvpMessageSent,
      outcome: { kind: "sent", reply: {} },
    });
    expect(channel.ack).toHaveBeenCalledWith(message);
    expect(log.info).toHaveBeenCalledWith(
      {
        correlationId: "c1",
        messageType: MESSAGE_TYPES.egvpMessageSent,
        outcome: "sent",
        problemType: undefined,
      },
      "ERV Versand reply received",
    );
  });

  it("acknowledges a reply only after onReply finished", async () => {
    const handled = deferred();
    const { channel, deliver } = await setUp(vi.fn(() => handled.promise));

    deliver({ correlationId: "c1", type: MESSAGE_TYPES.egvpMessageSent }, {});
    await settle();
    expect(channel.ack).not.toHaveBeenCalled();

    handled.resolve();
    await settle();
    expect(channel.ack).toHaveBeenCalledOnce();
  });

  it("hands a failure reply over with its problem", async () => {
    const { deliver, onReply } = await setUp();
    const problem = {
      type: PAYLOAD_INVALID_TYPE,
      title: "Payload Invalid",
      errors: [{ pointer: "#/receiver", detail: "must match pattern" }],
    };

    deliver({ correlationId: "c1", type: MESSAGE_TYPES.sendEgvpMessageFailed }, problem);
    await settle();

    expect(onReply).toHaveBeenCalledWith({
      correlationId: "c1",
      messageType: MESSAGE_TYPES.sendEgvpMessageFailed,
      outcome: { kind: "failed", problem },
    });
    expect(log.info).toHaveBeenCalledWith(
      {
        correlationId: "c1",
        messageType: MESSAGE_TYPES.sendEgvpMessageFailed,
        outcome: "failed",
        problemType: PAYLOAD_INVALID_TYPE,
      },
      "ERV Versand reply received",
    );
    // The details of a problem may hold personal data.
    expect(allLogged(log)).not.toContain("must match pattern");
  });

  it("treats any problem+json reply as a failure, whatever its message type", async () => {
    const { deliver, onReply } = await setUp();
    const problem = { type: RECEIVER_UNKNOWN_TYPE, title: "Receiver Unknown" };

    deliver(
      { correlationId: "c1", type: "future.v1", contentType: "application/problem+json" },
      problem,
    );
    await settle();

    expect(onReply.mock.lastCall![0].outcome).toEqual({ kind: "failed", problem });
  });

  it("hands over a reply of an unexpected type or without JSON as unreadable", async () => {
    const { channel, deliver, onReply } = await setUp();

    deliver({ correlationId: "c1", type: "unexpected.v1" }, {});
    deliver({ correlationId: "c2", type: MESSAGE_TYPES.egvpMessageSent }, "not json");
    deliver({ type: MESSAGE_TYPES.egvpMessageSent }, {});
    await settle();

    expect(onReply.mock.calls.map(([reply]) => reply)).toEqual([
      {
        correlationId: "c1",
        messageType: "unexpected.v1",
        outcome: { kind: "unreadable", reason: "Unexpected reply message type: unexpected.v1" },
      },
      {
        correlationId: "c2",
        messageType: MESSAGE_TYPES.egvpMessageSent,
        outcome: { kind: "unreadable", reason: "Reply payload is not valid JSON." },
      },
      {
        correlationId: undefined,
        messageType: MESSAGE_TYPES.egvpMessageSent,
        outcome: { kind: "sent", reply: {} },
      },
    ]);
    expect(channel.ack).toHaveBeenCalledTimes(3);
  });

  it("hands over a reply whose JSON is no object as unreadable", async () => {
    const { channel, deliver, onReply } = await setUp();

    deliver(
      { correlationId: "c1", type: "future.v1", contentType: "application/problem+json" },
      "null",
    );
    deliver({ correlationId: "c2", type: MESSAGE_TYPES.sendEgvpMessageFailed }, "[]");
    deliver({ correlationId: "c3", type: MESSAGE_TYPES.egvpMessageSent }, "42");
    await settle();

    expect(onReply.mock.calls.map(([reply]) => [reply.correlationId, reply.outcome])).toEqual([
      ["c1", { kind: "unreadable", reason: "Reply payload is not a JSON object." }],
      ["c2", { kind: "unreadable", reason: "Reply payload is not a JSON object." }],
      ["c3", { kind: "unreadable", reason: "Reply payload is not a JSON object." }],
    ]);
    expect(channel.ack).toHaveBeenCalledTimes(3);
  });

  it("drops a reply it cannot read without throwing, and logs it as an error", async () => {
    const { channel, onReply } = await setUp();
    // A message without properties makes reading it throw.
    const message = {
      content: Buffer.from("{}"),
      fields: { redelivered: false },
      properties: null as unknown as AmqpMessage["properties"],
    };
    const handler = channel.consume.mock.lastCall![1];

    expect(() => handler(message)).not.toThrow();
    await settle();

    expect(onReply).not.toHaveBeenCalled();
    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(message, false, false);
    expect(log.error).toHaveBeenCalledWith(
      { err: expect.any(TypeError), correlationId: undefined },
      "ERV Versand reply could not be read",
    );
  });

  it("treats an onReply that throws right away like one that fails", async () => {
    const { channel, deliver } = await setUp(
      vi.fn<(reply: ErvVersandReply) => Promise<void>>(() => {
        throw new Error("db");
      }),
    );

    const message = deliver({ correlationId: "c1", type: MESSAGE_TYPES.egvpMessageSent }, {});
    await settle();

    expect(channel.nack).toHaveBeenCalledWith(message, false, true);
  });

  it("offers a reply once more when onReply fails, then drops it", async () => {
    const { channel, deliver } = await setUp(vi.fn(async () => Promise.reject(new Error("db"))));

    const first = deliver({ correlationId: "c1", type: MESSAGE_TYPES.egvpMessageSent }, {});
    const again = deliver({ correlationId: "c1", type: MESSAGE_TYPES.egvpMessageSent }, {}, true);
    await settle();

    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack.mock.calls).toEqual([
      [first, false, true],
      [again, false, false],
    ]);
  });

  it("tells when the broker cancels the consumer", async () => {
    const { cancelByBroker, onCancel, onReply } = await setUp();

    cancelByBroker();

    expect(onCancel).toHaveBeenCalledOnce();
    expect(onReply).not.toHaveBeenCalled();
  });

  describe("without onReply", () => {
    it("consumes no reply queue", async () => {
      const { channel } = await sendOnly();

      expect(channel.consume).not.toHaveBeenCalled();
    });

    it("still listens for requests the broker returns", async () => {
      const { channel } = await sendOnly();

      expect(channel.on).toHaveBeenCalledWith("return", expect.any(Function));
    });

    it("still sends requests and waits for the broker's confirm", async () => {
      const { client, channel } = await sendOnly();

      await client.sendEgvpMessage(egvpMessage, "c1");

      expect(channel.publish.mock.lastCall![3]).toMatchObject({
        correlationId: "c1",
        type: MESSAGE_TYPES.sendEgvpMessage,
      });
      expect(channel.waitForConfirms).toHaveBeenCalledOnce();
    });

    it("rejects an unroutable request", async () => {
      const { client, returnBeforeConfirm } = await sendOnly();
      returnBeforeConfirm("c1");

      await expect(client.sendEgvpMessage(egvpMessage, "c1")).rejects.toThrow(
        ErvVersandUnroutableError,
      );
    });

    it("cancels nothing on close", async () => {
      const { client, channel } = await sendOnly();

      await client.close();

      expect(channel.cancel).not.toHaveBeenCalled();
    });
  });

  it("stops consuming on close", async () => {
    const { client, channel } = await setUp();

    await client.close();

    expect(channel.cancel).toHaveBeenCalledWith("consumer-1");
  });
});
