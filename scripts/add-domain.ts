import { parseArgs } from "node:util";

import { insertAllowedDomain } from "../app/adapters/users/allowed-domains.server.ts";
import { getDb } from "../app/database/database.ts";
import { migrateOnStartup } from "../app/database/migrate.ts";
import { CLI_ACTOR, log } from "../app/lib/infra/logging.ts";

try {
  const { values } = parseArgs({
    options: { domain: { type: "string" }, court: { type: "string" } },
  });
  await migrateOnStartup();
  // Every domain needs the court that the users who sign up through it get.
  const { domain, courtCode } = await insertAllowedDomain(getDb(), CLI_ACTOR, {
    domain: values.domain ?? "",
    courtCode: values.court ?? "",
  });
  log.info({ domain, courtCode }, "domain allowed; its addresses can now request a login link");
} catch (error) {
  log.error(
    { err: error },
    "could not allow domain; usage: pnpm domain:add --domain <domain> --court <GDS.Gerichte code>",
  );
  process.exitCode = 1;
} finally {
  await getDb().destroy();
}
