import { connect } from "amqplib";

import { requireEnv } from "./env.ts";
import { requireSecret } from "./secrets.ts";

const TIMEOUT_MS = 5000;

// Opens a connection to the RabbitMQ broker. The caller closes it.
//
// Production still connects over TLS with a separate host, port and vhost. Every other
// environment gets one connection URI (protocol, host, port and vhost), which the Basisdienst:
// ERV Versand provides next to the username and password. Secrets are read on every call, so a
// reconnect picks up rotated credentials.
export function connectRabbitMq() {
  const username = requireSecret("rabbitmq", "RABBITMQ_USER");
  const password = requireSecret("rabbitmq", "RABBITMQ_PASSWORD");

  if (process.env.DEPLOYMENT_ENVIRONMENT === "production") {
    return connect(
      {
        protocol: "amqps",
        hostname: requireEnv("RABBITMQ_HOST"),
        port: Number.parseInt(requireEnv("RABBITMQ_PORT"), 10),
        vhost: requireEnv("RABBITMQ_VHOST"),
        username,
        password,
      },
      { timeout: TIMEOUT_MS },
    );
  }

  const url = parseUri(requireSecret("rabbitmq", "RABBITMQ_URI"));
  // The separate credentials win over any in the URI. The URL setters percent-encode them.
  url.username = username;
  url.password = password;
  return connect(url.toString(), { timeout: TIMEOUT_MS });
}

// The vhost connectRabbitMq() connects to, for the log. Outside production it is the decoded path
// of the URI, read the way amqplib reads it (no path means "/"). Never log the URI itself: it can
// hold credentials.
export function rabbitMqVhost(): string {
  if (process.env.DEPLOYMENT_ENVIRONMENT === "production") return requireEnv("RABBITMQ_VHOST");
  const path = parseUri(requireSecret("rabbitmq", "RABBITMQ_URI")).pathname.slice(1);
  return path ? decodeURIComponent(path) : "/";
}

function parseUri(value: string): URL {
  try {
    return new URL(value);
  } catch {
    // Without the cause: Node's error carries the input, which can hold credentials, into the log.
    throw new Error("RABBITMQ_URI is not a valid URL");
  }
}
