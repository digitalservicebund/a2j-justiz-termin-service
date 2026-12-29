import { LOCK_MINUTES } from "~/core/domain/second-factor";

// What the pages of the second factor and their action share.

// The name of the code field.
export const CODE_FIELD = "code";

export const codeMessages = {
  invalid: "Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App ein",
  wrong: "Der Code ist falsch oder abgelaufen. Geben Sie den aktuellen Code aus Ihrer App ein",
  locked: `Sie haben zu oft einen falschen Code eingegeben. Versuchen Sie es in ${LOCK_MINUTES} Minuten noch einmal`,
};
