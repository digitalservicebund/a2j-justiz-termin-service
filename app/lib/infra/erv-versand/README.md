# ERV Versand client

The connection to the Basisdienst: ERV Versand. The app uses it on the server, as an alternative to
e-mail, to send messages through the electronic legal transport (ERV) to a participant's SAFE-ID.
The binding specification is
[`api/example-client.asyncapi.yaml`](https://github.com/digitalservicebund/a2j-basisdienst-erv-versand/blob/main/api/example-client.asyncapi.yaml)
on `main` of the Basisdienst repository, with the schemas in `api/schemas/`.

- [`erv-versand-messages.ts`](./erv-versand-messages.ts): payload types for all request and reply
  messages, written by hand after the Basisdienst's schemas, which remain the source of truth. As
  supplied by the Basisdienst team, apart from formatting.
- [`erv-versand-client.ts`](./erv-versand-client.ts): publishes requests and consumes the replies,
  on top of an AMQP confirm channel. Based on the request-reply client of the Basisdienst team, but
  asynchronous (see below).
- [`erv-versand-connection.ts`](./erv-versand-connection.ts): the one connection per process,
  started with the server (`startBackgroundWork()` in `app/app.ts`). It reconnects by itself.

## Why asynchronous

The Basisdienst team's client keeps pending requests in memory and waits for each reply. That fails
as soon as two clients consume the same reply queue `replies.<userId>`, which happens with two
concurrent requests or two app instances: RabbitMQ hands the replies to the consumers in turn, so
a client can get another one's reply, and its own request times out although it went out.

This client does not wait. The caller chooses the correlation ID and stores it before publishing
(the ERV invitation is recorded as pending). Every reply goes to `onReply`, at whichever instance it
arrives, which settles the stored invitation with the same correlation ID. A reply is acknowledged
once it was handled; if handling fails, it is offered once more, then dropped. A reply that
cannot be read at all is logged as an error and dropped right away, so it cannot stop the server.

## Usage

```typescript
import { ervVersandClient, startErvVersand } from "../infra/erv-versand/erv-versand-connection.ts";

// Once, when the server starts:
startErvVersand(async (reply) => {
  // reply.outcome is "sent", "failed" (with an RFC 9457 problem) or "unreadable"
  await settleInvitation(reply.correlationId, reply.outcome);
});

// For every message, after storing the correlation ID:
const client = await ervVersandClient();
await client.sendEgvpMessage(
  {
    receiver: "DE.Justiz.71051095-c471-46e3-1760-56d2229c3bb2.a740",
    xjustizMessage: { content: base64EncodedXjustizMessage },
  },
  correlationId,
);
```

`sendEgvpMessage` resolves once the broker confirmed the request. Do not log SAFE-IDs or message
contents, only ids (see `app/lib/erv/send-erv-invitation.ts` and `app/lib/erv/erv-replies.ts`).

## Behavior

- Requests go to the `requests` exchange with an **empty routing key** and the native AMQP properties `correlation-id`,
  `user-id`, and `type`. The specification documents them as headers only due to limitations of
  AsyncAPI.
- Replies are consumed from the queue `replies.<userId>`, which the Basisdienst provides.
- A reply is `failed` when its type is one of the failure types or its content type is
  `application/problem+json`, and `unreadable` when its type is unknown or its payload is no JSON object.
  Always handle unknown problem types, for forward compatibility.
- If the broker cancels the consumer or the connection drops, the connection is reopened, first
  after one second, then waiting twice as long each time, at most a minute.
- The routing key is empty because request messages have no routing key: the Basisdienst binds its
  request queue to the `requests` exchange with an empty binding key. We first published with the
  key `requests`, which the STACKIT broker returned as `312 NO_ROUTE`; the Basisdienst confirmed
  that their prototype had been wrong and has since fixed it. The `requests` channel in the
  AsyncAPI specification may still show `requests` as its address, which is not a routing key.
- Requests are published with `mandatory`. A broker that cannot route a request to any queue
  (a missing binding of the `requests` exchange, or a routing key other than the empty one) still acks it, but returns it first
  (`basic.return`, typically `312 NO_ROUTE`). The send then rejects with
  `ErvVersandUnroutableError`, like a nack, and the invitation is recorded as not handed over.
  Without `mandatory` the broker would ack and silently drop the request.

## Debugging

The log names ids only. Follow one request by its `correlationId`:

| Log line                                      | Meaning                                                                                                                                              |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ERV Versand connected`                       | Connection is up: `vhost`, broker `product` and `version`.                                                                                           |
| `ERV invitation handing over`                 | Ties the `correlationId` to the `appointmentId` and `participantId`.                                                                                 |
| `ERV Versand request publishing`              | Published: `messageType`, `exchange`, `routingKey` (empty), size in `bytes`.                                                                         |
| `ERV Versand request returned as unroutable`  | (error) No queue is bound for it: `replyCode`, `replyText`, `exchange`, `routingKey`.                                                                |
| `ERV Versand request confirmed by the broker` | The broker acked it after `confirmMs`.                                                                                                               |
| `ERV Versand reply received`                  | A reply arrived: `messageType`, `outcome`, and `problemType` for a failure reply.                                                                    |
| `ERV Versand channel failed` / `… closed`     | The channel ended; `closeCode` and `closeReason` tell why (for example `404` missing queue).                                                         |
| `ERV Versand connection failed` / `… closed`  | (warn) The connection ended, with `closeCode` and `closeReason` if it was not a normal close. The app reconnects.                                    |
| `could not connect to the ERV Versand`        | An attempt to (re)connect failed, with the number of `failures` in a row. A warning at first, an error (and a Sentry event) from the third in a row. |

What the outcome of a request means:

- **Returned as unroutable**: the broker has no binding (or no queue) for the `requests` exchange
  in this vhost. Nothing will process the request. Fix the broker setup.
- **Confirmed, but no reply ever arrives**: the request was routed to a queue, but nothing consumes
  it, or a policy (such as a message TTL or queue length limit without a dead-letter exchange)
  drops it. Check the queue on the broker side.
- **Reply with `outcome: "failed"`**: the Basisdienst processed the request and rejected it; the
  `problemType` says why (for example an invalid payload or an unknown receiver).
