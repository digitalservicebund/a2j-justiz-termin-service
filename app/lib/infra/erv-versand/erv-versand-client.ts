import { log } from "../logging.ts";
import type {
  EgvpMessageSent,
  SendEgvpExampleMessage,
  SendEgvpMessage,
  SendEgvpMessageFailed,
} from "./erv-versand-messages.ts";

/**
 * Creates a client for the Basisdienst: ERV Versand on top of an existing AMQP confirm channel (for
 * example an `amqplib` `ConfirmChannel`). It starts consuming the client's reply queue
 * `replies.<userId>` right away and hands every reply to `onReply`.
 *
 * Unlike the request-reply client of the Basisdienst team, it does not wait for replies in memory:
 * the caller chooses the correlation ID, keeps it (in the database), and matches the reply in
 * `onReply`. So a reply is handled wherever it arrives, also at another instance that shares the
 * reply queue or after a restart.
 */
export async function createErvVersandClient(
  options: ErvVersandClientOptions,
): Promise<ErvVersandClient> {
  const { channel, userId, onReply, onCancel } = options;

  // A process that only sends, such as the daily job, passes no onReply and consumes nothing: the
  // replies go to the server, which settles them.
  const consumerTag = onReply
    ? (
        await channel.consume(
          replyQueueName(userId),
          (message) => {
            if (message === null) {
              onCancel?.();
              return;
            }
            // This callback runs inside amqplib: an exception thrown here would end the process, and
            // the unacknowledged reply would come back after the restart. So a reply that cannot be
            // read is logged and dropped instead.
            let reply: ErvVersandReply;
            try {
              reply = readReply(message);
              log.info(
                {
                  correlationId: reply.correlationId,
                  messageType: reply.messageType,
                  outcome: reply.outcome.kind,
                  problemType:
                    reply.outcome.kind === "failed" ? reply.outcome.problem.type : undefined,
                },
                "ERV Versand reply received",
              );
            } catch (error) {
              log.error(
                { err: error, correlationId: message.properties?.correlationId },
                "ERV Versand reply could not be read",
              );
              channel.nack(message, false, false);
              return;
            }
            // Acknowledged once handled. A reply that could not be handled is offered once more, then
            // dropped, so a reply that always fails cannot block the queue.
            Promise.resolve()
              .then(() => onReply(reply))
              .then(
                () => channel.ack(message),
                () => channel.nack(message, false, !message.fields.redelivered),
              );
          },
          { noAck: false },
        )
      ).consumerTag
    : undefined;

  // Requests waiting for their confirm, by correlation ID, with the broker's return if it could not
  // route the request to any queue.
  const awaitingConfirm = new Map<string, AmqpReturnedMessage["fields"] | undefined>();

  // Ordering, checked in amqplib 2.4.3: RabbitMQ sends the basic.return of an unroutable mandatory
  // publish before its basic.ack, and amqplib handles a channel's frames in the order they arrive.
  // It emits `return` synchronously once the returned message's last frame is read
  // (acceptDeliveryOrReturn in lib/channel.js), before it reads the ack. The ack then settles the
  // promise of waitForConfirms(), which resumes publish() in a later microtask. So once the confirm
  // has resolved, the return of the same request has always been recorded: no timeout is needed.
  channel.on("return", ({ fields, properties }) => {
    const { correlationId } = properties;
    log.error(
      {
        correlationId,
        replyCode: fields.replyCode,
        replyText: fields.replyText,
        exchange: fields.exchange,
        routingKey: fields.routingKey,
      },
      "ERV Versand request returned as unroutable",
    );
    if (correlationId !== undefined && awaitingConfirm.has(correlationId)) {
      awaitingConfirm.set(correlationId, fields);
    }
  });

  async function publish(messageType: string, payload: object, correlationId: string) {
    const content = Buffer.from(JSON.stringify(payload));
    log.info(
      {
        correlationId,
        messageType,
        exchange: REQUEST_EXCHANGE,
        routingKey: REQUEST_ROUTING_KEY,
        bytes: content.byteLength,
      },
      "ERV Versand request publishing",
    );
    awaitingConfirm.set(correlationId, undefined);
    try {
      const publishedAt = performance.now();
      channel.publish(REQUEST_EXCHANGE, REQUEST_ROUTING_KEY, content, {
        // Native AMQP properties, NOT headers. The specification documents them as headers only
        // due to limitations of AsyncAPI.
        correlationId,
        userId,
        type: messageType,
        contentType: "application/json",
        persistent: true,
        // The broker returns a request it cannot route to any queue, instead of dropping it.
        mandatory: true,
      });
      // The broker has taken over the request, so it is not lost if this process stops.
      await channel.waitForConfirms();
      log.info(
        { correlationId, confirmMs: Math.round(performance.now() - publishedAt) },
        "ERV Versand request confirmed by the broker",
      );
      const returned = awaitingConfirm.get(correlationId);
      if (returned) throw new ErvVersandUnroutableError(returned.replyCode, returned.replyText);
    } finally {
      awaitingConfirm.delete(correlationId);
    }
  }

  return {
    sendEgvpMessage: (payload, correlationId) =>
      publish(MESSAGE_TYPES.sendEgvpMessage, payload, correlationId),
    sendEgvpExampleMessage: (payload, correlationId) =>
      publish(MESSAGE_TYPES.sendEgvpExampleMessage, payload, correlationId),
    async close() {
      if (consumerTag !== undefined) await channel.cancel(consumerTag);
    },
  };
}

export type ErvVersandClient = {
  /**
   * Sends an EGVP message directly to a receiver. Resolves once the broker confirmed the request;
   * the reply comes later through `onReply` with the same correlation ID. Rejects with an
   * `ErvVersandUnroutableError` when the broker could not route the request to any queue.
   */
  sendEgvpMessage(payload: SendEgvpMessage, correlationId: string): Promise<void>;

  /**
   * Sends a static example message without attachments. Intended for first client integration
   * tests.
   */
  sendEgvpExampleMessage(payload: SendEgvpExampleMessage, correlationId: string): Promise<void>;

  /** Stops consuming replies. */
  close(): Promise<void>;
};

export type ErvVersandClientOptions = {
  /** AMQP confirm channel of a connection authenticated as `userId` */
  channel: AmqpChannel;

  /**
   * User of the AMQP connection. The broker verifies the `user-id` property against it, and
   * replies are routed to the queue `replies.<userId>`.
   */
  userId: string;

  /**
   * Called for every reply. The reply is acknowledged once the promise resolves. If it rejects,
   * the reply is offered once more, then dropped. Without it, the client only sends and consumes
   * no replies.
   */
  onReply?: (reply: ErvVersandReply) => Promise<void>;

  /** Called when the broker cancels the consumer, for example because the queue was deleted. */
  onCancel?: () => void;
};

/**
 * A reply of the Basisdienst. Domain failures come as `failed` with an RFC 9457 problem. A reply
 * of an unknown type or with a payload that is no JSON object is `unreadable`.
 */
export type ErvVersandReply = {
  correlationId: string | undefined;
  messageType: string | undefined;
  outcome:
    | { kind: "sent"; reply: EgvpMessageSent }
    | { kind: "failed"; problem: SendEgvpMessageFailed }
    | { kind: "unreadable"; reason: string };
};

/**
 * The minimal subset of an AMQP confirm channel used by the client. The promise based
 * `ConfirmChannel` of `amqplib` satisfies it structurally.
 */
export type AmqpChannel = {
  publish(
    exchange: string,
    routingKey: string,
    content: Buffer,
    options: {
      correlationId: string;
      userId: string;
      type: string;
      contentType: string;
      persistent: boolean;
      mandatory: boolean;
    },
  ): boolean;
  on(event: "return", listener: (message: AmqpReturnedMessage) => void): unknown;
  waitForConfirms(): Promise<void>;
  consume(
    queue: string,
    onMessage: (message: AmqpMessage | null) => void,
    options: { noAck: boolean },
  ): Promise<{ consumerTag: string }>;
  cancel(consumerTag: string): Promise<unknown>;
  ack(message: AmqpMessage): void;
  nack(message: AmqpMessage, allUpTo: boolean, requeue: boolean): void;
};

export type AmqpMessage = {
  content: Buffer;
  fields: { redelivered: boolean };
  properties: {
    correlationId?: string;
    type?: string;
    contentType?: string;
  };
};

/** A request the broker returned because it could not route it to any queue (basic.return). */
export type AmqpReturnedMessage = {
  fields: { replyCode?: number; replyText?: string; exchange?: string; routingKey?: string };
  properties: { correlationId?: string };
};

/**
 * The broker confirmed the request but could not route it to any queue, so nobody processes it and
 * no reply comes. Usually a missing binding of the exchange.
 */
export class ErvVersandUnroutableError extends Error {
  readonly replyCode: number | undefined;
  readonly replyText: string | undefined;

  constructor(replyCode: number | undefined, replyText: string | undefined) {
    super(`The broker returned the request as unroutable: ${replyCode} ${replyText}`);
    this.name = "ErvVersandUnroutableError";
    this.replyCode = replyCode;
    this.replyText = replyText;
  }
}

export const MESSAGE_TYPES = {
  sendEgvpMessage: "de.justiz.basisdienst.erv.send-egvp-message.v1",
  sendEgvpExampleMessage: "de.justiz.basisdienst.erv.send-egvp-example-message.v1",
  egvpMessageSent: "de.justiz.basisdienst.erv.egvp-message-sent.v1",
  sendEgvpMessageFailed: "de.justiz.basisdienst.erv.send-egvp-message-failed.v1",
  sendEgvpExampleMessageFailed: "de.justiz.basisdienst.erv.send-egvp-example-message-failed.v1",
} as const;

const REQUEST_EXCHANGE = "requests";
// Requests have no routing key: the Basisdienst binds its request queue to the `requests` exchange
// with an empty binding key. A non-empty key is returned as unroutable (312 NO_ROUTE).
const REQUEST_ROUTING_KEY = "";

/** The queue the Basisdienst routes the replies to this AMQP user's requests to. */
export const replyQueueName = (userId: string) => `replies.${userId}`;

const FAILURE_MESSAGE_TYPES: ReadonlySet<string> = new Set([
  MESSAGE_TYPES.sendEgvpMessageFailed,
  MESSAGE_TYPES.sendEgvpExampleMessageFailed,
]);

function readReply(message: AmqpMessage): ErvVersandReply {
  const { correlationId, type: messageType, contentType } = message.properties;
  const reply = (outcome: ErvVersandReply["outcome"]) => ({ correlationId, messageType, outcome });

  let payload: unknown;
  try {
    payload = JSON.parse(message.content.toString("utf8"));
  } catch {
    return reply({ kind: "unreadable", reason: "Reply payload is not valid JSON." });
  }
  // Valid JSON such as `null`, a number or a list is no reply or problem either.
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return reply({ kind: "unreadable", reason: "Reply payload is not a JSON object." });
  }

  if (messageType === MESSAGE_TYPES.egvpMessageSent) {
    return reply({ kind: "sent", reply: payload as EgvpMessageSent });
  }
  if (
    (messageType !== undefined && FAILURE_MESSAGE_TYPES.has(messageType)) ||
    contentType === "application/problem+json"
  ) {
    return reply({ kind: "failed", problem: payload as SendEgvpMessageFailed });
  }
  return reply({ kind: "unreadable", reason: `Unexpected reply message type: ${messageType}` });
}
