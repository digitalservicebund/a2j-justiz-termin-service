import { log } from "../logging.ts";
import { connectRabbitMq, rabbitMqVhost } from "../rabbitmq.ts";
import { requireSecret } from "../secrets.ts";
import {
  createErvVersandClient,
  type ErvVersandClient,
  type ErvVersandReply,
} from "./erv-versand-client.ts";

type Connection = Awaited<ReturnType<typeof connectRabbitMq>>;

type State = {
  onReply?: (reply: ErvVersandReply) => Promise<void>;
  client?: Promise<ErvVersandClient>;
  connection?: Connection;
  retry?: ReturnType<typeof setTimeout>;
  attempts: number;
  // Attempts to connect that failed in a row, since the last one that succeeded.
  failures: number;
};

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 60_000;

// The broker drops connections now and then, for example when it restarts or fails over, and the
// next attempt reconnects. Only from this many failed attempts in a row is the broker treated as
// down and logged as an error, which also reaches Sentry (ADR 18).
export const FAILURES_BEFORE_ERROR = 3;

// One connection to the Basisdienst: ERV Versand per process, for sending and for the replies. It
// lives on globalThis, so the development server's module reloads do not open a second one.
const STATE_KEY = Symbol.for("jts.ervVersand");
const globalState = globalThis as typeof globalThis & { [STATE_KEY]?: State };
const state = (): State => (globalState[STATE_KEY] ??= { attempts: 0, failures: 0 });

// Connects to the Basisdienst and consumes its replies with `onReply`, now and after every lost
// connection. Called once when the server starts. If the broker cannot be reached, it tries again
// later, waiting longer each time.
export function startErvVersand(onReply: (reply: ErvVersandReply) => Promise<void>): void {
  const current = state();
  if (current.onReply) return;
  current.onReply = onReply;
  connected().catch(() => {
    // Logged and retried in connected().
  });
}

// The client of this process, once it is connected. Rejects if the Basisdienst cannot be reached.
export function ervVersandClient(): Promise<ErvVersandClient> {
  return connected();
}

// Closes the connection and forgets the reply handler, so nothing reconnects.
export async function stopErvVersand(): Promise<void> {
  const current = state();
  clearTimeout(current.retry);
  const { connection } = current;
  delete globalState[STATE_KEY];
  await connection?.close().catch(() => {});
}

function connected(): Promise<ErvVersandClient> {
  const current = state();
  current.client ??= connect(current).catch((error: unknown) => {
    current.client = undefined;
    current.failures += 1;
    const level = current.failures >= FAILURES_BEFORE_ERROR ? "error" : "warn";
    log[level]({ err: error, failures: current.failures }, "could not connect to the ERV Versand");
    scheduleReconnect(current);
    throw error;
  });
  return current.client;
}

async function connect(current: State): Promise<ErvVersandClient> {
  const { onReply } = current;
  if (!onReply) throw new Error("The ERV Versand was not started.");

  const connection = await connectRabbitMq();
  current.connection = connection;
  // A lost connection is reopened (see "close" below), so it is a warning. Failing to reopen it is
  // an error, in connected().
  connection.on("error", (error: unknown) =>
    log.warn({ err: error, ...closeDetails(error) }, "ERV Versand connection failed"),
  );
  // amqplib passes the error a connection closed with, if it did not close normally.
  connection.on("close", (error?: unknown) => {
    if (state() !== current) return;
    log.warn(closeDetails(error), "ERV Versand connection closed");
    current.client = undefined;
    current.connection = undefined;
    scheduleReconnect(current);
  });

  try {
    const channel = await connection.createConfirmChannel();
    // An error the broker closes the channel with, such as a missing reply queue, also comes as an
    // event. Unheard, it would bring down the process; the connection closes and is reopened.
    channel.on("error", (error: unknown) =>
      log.error({ err: error, ...closeDetails(error) }, "ERV Versand channel failed"),
    );
    // Without its channel the client can neither send nor receive: start over with a new connection.
    // The close code and reason come with the "channel failed" error just before, if there was one.
    channel.on("close", () => {
      log.warn("ERV Versand channel closed");
      connection.close().catch(() => {});
    });
    // The client listens for returned requests on this channel. A new connection gets a new
    // channel and a new client, so the listener is registered again after every reconnect.
    const client = await createErvVersandClient({
      channel,
      userId: requireSecret("rabbitmq", "RABBITMQ_USER"),
      onReply,
      // Without a consumer, replies would pile up unread. A new connection starts a new one.
      onCancel: () => {
        log.error("ERV Versand reply consumer was cancelled by the broker");
        connection.close().catch(() => {});
      },
    });
    current.attempts = 0;
    current.failures = 0;
    const { product, version } = connection.connection.serverProperties;
    log.info({ vhost: rabbitMqVhost(), product, version }, "ERV Versand connected");
    return client;
  } catch (error) {
    await connection.close().catch(() => {});
    throw error;
  }
}

// A connection that only sends, for a process that runs once and stops, such as the daily job. It
// consumes no replies: the server's connection gets all of them and settles them. Close it when the
// process is done; it does not reconnect.
export async function openErvVersandSender(): Promise<{
  client: ErvVersandClient;
  close: () => Promise<void>;
}> {
  const connection = await connectRabbitMq();
  connection.on("error", (error: unknown) =>
    log.error({ err: error, ...closeDetails(error) }, "ERV Versand connection failed"),
  );
  try {
    const channel = await connection.createConfirmChannel();
    channel.on("error", (error: unknown) =>
      log.error({ err: error, ...closeDetails(error) }, "ERV Versand channel failed"),
    );
    const client = await createErvVersandClient({
      channel,
      userId: requireSecret("rabbitmq", "RABBITMQ_USER"),
    });
    log.info({ vhost: rabbitMqVhost() }, "ERV Versand connected for sending");
    return { client, close: () => connection.close().catch(() => {}) };
  } catch (error) {
    await connection.close().catch(() => {});
    throw error;
  }
}

// The AMQP close code and reason of an error amqplib closed a channel or connection with, such as
// `404` and `Channel closed by server: 404 (NOT-FOUND) with message "…"`. Empty for a normal close.
function closeDetails(error: unknown): { closeCode?: unknown; closeReason?: string } {
  if (!(error instanceof Error)) return {};
  return { closeCode: (error as Error & { code?: unknown }).code, closeReason: error.message };
}

function scheduleReconnect(current: State): void {
  if (!current.onReply || current.retry !== undefined || state() !== current) return;
  const delay = Math.min(FIRST_RETRY_MS * 2 ** current.attempts, MAX_RETRY_MS);
  current.attempts += 1;
  current.retry = setTimeout(() => {
    current.retry = undefined;
    connected().catch(() => {
      // Logged and retried in connected().
    });
  }, delay);
  current.retry.unref?.();
}
