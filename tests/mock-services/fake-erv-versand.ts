// A stand-in for the Basisdienst: ERV Versand on the local RabbitMQ, for development and E2E tests.
// docker-compose.yml runs it as the service `erv-versand`. It sends nothing anywhere: it sets up the
// exchange and queues the real Basisdienst provides, answers every request the way it would (see
// answer() in fake-erv-versand-core.ts) and keeps the requests for its HTTP API on HTTP_PORT.
import { createServer } from "node:http";

import { log } from "../../app/lib/infra/logging.ts";
import { connectRabbitMq } from "../../app/lib/infra/rabbitmq.ts";
import {
  answer,
  MessageStore,
  parsePayload,
  receivedMessage,
  retry,
  route,
} from "./fake-erv-versand-core.ts";

const REQUEST_EXCHANGE = "requests";
const REQUEST_BINDING_KEY = "";
const REQUEST_QUEUE = "erv-versand.requests";
const HTTP_PORT = Number.parseInt(process.env.HTTP_PORT ?? "8080", 10);
// How long to keep trying to reach RabbitMQ at startup. Its container can report healthy a moment
// before it accepts connections, and in development it may start after this fake.
const CONNECT_TIMEOUT_MS = 60_000;
const CONNECT_RETRY_DELAY_MS = 500;

const store = new MessageStore();
let ready = false;
let stopping = false;
let connection: Awaited<ReturnType<typeof connectRabbitMq>> | undefined;

const server = createServer((request, response) => {
  const { status, headers, body } = route(
    store,
    ready,
    request.method ?? "GET",
    new URL(request.url ?? "/", "http://localhost"),
  );
  response.writeHead(status, headers).end(body);
}).listen(HTTP_PORT, () => log.info({ port: HTTP_PORT }, "fake ERV Versand: HTTP API listening"));

// `docker compose down` sends SIGTERM, Ctrl+C sends SIGINT. Close the connection, so RabbitMQ
// requeues nothing half-handled, and stop right away instead of waiting to be killed.
async function stop(signal: NodeJS.Signals) {
  if (stopping) return;
  stopping = true;
  ready = false;
  log.info({ signal }, "fake ERV Versand: stopping");
  server.close();
  try {
    await connection?.close();
  } catch (error) {
    log.warn({ err: error }, "fake ERV Versand: could not close the RabbitMQ connection");
  }
  process.exit(0);
}
process.once("SIGTERM", (signal) => void stop(signal));
process.once("SIGINT", (signal) => void stop(signal));

try {
  connection = await retry(connectRabbitMq, {
    timeoutMs: CONNECT_TIMEOUT_MS,
    delayMs: CONNECT_RETRY_DELAY_MS,
    onRetry: (error, attempt) =>
      log.warn({ err: error, attempt }, "fake ERV Versand: RabbitMQ not reachable yet, retrying"),
  });
  // Without its connection the fake answers nothing, so /health must not stay at 200. Exit, and
  // the restart policy starts it again.
  connection.on("close", () => {
    if (stopping) return;
    log.error("fake ERV Versand: RabbitMQ connection closed");
    process.exit(1);
  });
  connection.on("error", (error) => log.error({ err: error }, "fake ERV Versand: RabbitMQ error"));
  const channel = await connection.createChannel();
  await channel.assertExchange(REQUEST_EXCHANGE, "direct", { durable: true });
  await channel.assertQueue(REQUEST_QUEUE, { durable: true });
  // Like the real Basisdienst: requests have no routing key, so the binding key is empty. A request
  // published with any other key is returned as unroutable (312 NO_ROUTE).
  await channel.bindQueue(REQUEST_QUEUE, REQUEST_EXCHANGE, REQUEST_BINDING_KEY);
  // Drop the binding older versions of this fake made, which lives on in a kept RabbitMQ volume.
  await channel.unbindQueue(REQUEST_QUEUE, REQUEST_EXCHANGE, "requests");
  // The app's reply queue. The real Basisdienst provisions one per client.
  await channel.assertQueue(`replies.${process.env.RABBITMQ_USER}`, { durable: true });

  await channel.consume(REQUEST_QUEUE, (message) => {
    if (message === null) {
      log.error("fake ERV Versand: request consumer was cancelled");
      process.exit(1);
    }
    const { correlationId, userId, type } = message.properties;
    const payload = parsePayload(message.content);
    const reply = answer(type, payload);
    store.add(receivedMessage({ correlationId, userId, type }, payload, reply, new Date()));
    // Like the real Basisdienst, a request without a user ID cannot be answered and is dropped.
    if (reply && userId) {
      channel.sendToQueue(`replies.${userId}`, Buffer.from(JSON.stringify(reply.payload)), {
        correlationId,
        type: reply.type,
        contentType: reply.contentType,
        persistent: true,
      });
    }
    log.info({ type, correlationId, reply: reply?.type }, "fake ERV Versand: answered");
    channel.ack(message);
  });

  ready = true;
  log.info("fake ERV Versand: waiting for requests");
} catch (error) {
  log.error({ err: error }, "fake ERV Versand could not start");
  process.exit(1);
}
