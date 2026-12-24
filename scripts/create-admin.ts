import { parseArgs } from "node:util";

import { insertUser } from "../app/adapters/users/users.server.ts";
import { NewUserSchema, rolesFrom } from "../app/core/domain/user.ts";
import { getDb } from "../app/database/database.ts";
import { migrateOnStartup } from "../app/database/migrate.ts";
import { CLI_ACTOR, log } from "../app/lib/infra/logging.ts";

try {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      // Optional, like on the administration page.
      name: { type: "string" },
      // Optional: a GDS.Gerichte code, or F-TEST for Testgericht. With a court the administrator
      // is also a judge and can make Terminanfragen; without one they only manage people and
      // domains.
      court: { type: "string" },
    },
  });
  const courtCode = values.court ?? null;
  const input = NewUserSchema.parse({
    email: values.email,
    name: values.name ?? "",
    roles: rolesFrom({ admin: true, courtCode }),
  });
  await migrateOnStartup();
  const user = await insertUser(getDb(), CLI_ACTOR, { ...input, courtCode });
  log.info({ userId: user.id }, "administrator created; request a magic link on the login page");
} catch (error) {
  log.error(
    { err: error },
    "could not create administrator; usage: pnpm user:create-admin --email <email> [--name <name>] [--court <GDS.Gerichte code or F-TEST>]",
  );
  process.exitCode = 1;
} finally {
  await getDb().destroy();
}
