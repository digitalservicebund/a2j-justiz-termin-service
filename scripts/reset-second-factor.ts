import { parseArgs } from "node:util";

import { resetSecondFactor } from "../app/adapters/session/second-factor-store.server.ts";
import { findUserIdByEmail } from "../app/adapters/users/users.server.ts";
import { getDb } from "../app/database/database.ts";
import { CLI_ACTOR, log } from "../app/lib/infra/logging.ts";

// Removes the second factor of an administrator (ADR 19), for when no other administrator can
// reset it on the administration page, and for every administrator after BETTER_AUTH_SECRET was
// rotated, as the plugin encrypts the secrets with it. The person sets up a new factor at their next
// visit to the administration.
try {
  const { values } = parseArgs({ options: { email: { type: "string" } } });
  if (!values.email) throw new Error("--email is missing");
  const userId = await findUserIdByEmail(getDb(), values.email);
  if (!userId) throw new Error("no user with this address");
  await resetSecondFactor(getDb(), CLI_ACTOR, userId, "cli");
  log.info({ userId }, "second factor reset; the user sets up a new one in the administration");
} catch (error) {
  log.error(
    { err: error },
    "could not reset second factor; usage: pnpm user:reset-2fa --email <email>",
  );
  process.exitCode = 1;
} finally {
  await getDb().destroy();
}
