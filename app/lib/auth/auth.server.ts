import { betterAuth } from "better-auth";
import { magicLink, twoFactor } from "better-auth/plugins";

import { signupCourtOf } from "../../adapters/users/allowed-domains.server.ts";
import {
  addressKey,
  takeMagicLinkAllowance,
} from "../../adapters/users/magic-link-throttle.server.ts";
import { canSignIn, findUserIdByEmail } from "../../adapters/users/users.server.ts";
import { SELF_SIGNUP_ROLES } from "../../core/domain/user.ts";
import { getDb } from "../../database/database.ts";
import { sendMagicLinkEmail } from "../email/send-magic-link-email.ts";
import { runInBackground } from "../infra/background-tasks.ts";
import { requireEnv } from "../infra/env.ts";
import { ANONYMOUS_ACTOR, logAudit } from "../infra/logging.ts";
import { AUTH_BASE_PATH, BASE_PATH } from "../web/base-path.ts";
import { PRODUCT_NAME } from "../web/page-meta.ts";
import { getAuthSecret } from "./auth-secret.ts";

// Paths of Better Auth, relative to its base path.
export const MAGIC_LINK_REQUEST_PATH = "/sign-in/magic-link";
export const MAGIC_LINK_VERIFY_PATH = "/magic-link/verify";

// Limits per IP address (ADR 16): requests for a link, and clicks on one.
export const MAGIC_LINK_REQUESTS_PER_IP = { window: 10 * 60, max: 20 };
export const MAGIC_LINK_CLICKS_PER_IP = { window: 60, max: 20 };

// The error a clicked link brings to the start page when the clicks per IP address ran out.
export const RATE_LIMITED_ERROR = "RATE_LIMITED";

// The second factor of administrators (ADR 19): TOTP from Better Auth's two-factor plugin. Users
// sign in with a magic link and have no password, so the plugin asks for none. The administration
// calls the plugin on the server (second-factor.server.ts); its HTTP endpoints are switched off
// below, because a session from a magic link alone could otherwise remove the factor through them.
function createTwoFactorPlugin() {
  return twoFactor({ allowPasswordless: true, issuer: PRODUCT_NAME });
}

// The paths of the plugin's endpoints, relative to Better Auth's base path.
function twoFactorPaths(): string[] {
  return Object.values(createTwoFactorPlugin().endpoints).map((endpoint) => endpoint.path);
}

function createAuth() {
  return betterAuth({
    appName: "Justiz Termin Service",
    baseURL: requireEnv("BASE_URL"),
    basePath: AUTH_BASE_PATH,
    advanced: {
      // Other apps may share the host, so name and scope the cookies to this one.
      cookiePrefix: "jts",
      defaultCookieAttributes: { path: BASE_PATH },
    },
    secret: getAuthSecret(),
    disabledPaths: twoFactorPaths(),
    database: { db: getDb(), type: "postgres" },
    user: {
      additionalFields: {
        roles: { type: "string[]", required: true, input: false },
        // The court of a judge. Written with the user, so the check that a judge has a court
        // (migration 0029) holds from the first insert.
        court_code: { type: "string", required: false, input: false },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    // Limits per IP address and path (ADR 16), counted in Postgres so that the replicas share them.
    // Courts often reach the internet through a few shared addresses, so the limits for the magic
    // link are generous; the limit per e-mail address is in sendMagicLink below. Better Auth takes
    // the IP address from X-Forwarded-For, which Traefik sets, and counts IPv6 addresses per /64.
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        [MAGIC_LINK_REQUEST_PATH]: MAGIC_LINK_REQUESTS_PER_IP,
        [MAGIC_LINK_VERIFY_PATH]: MAGIC_LINK_CLICKS_PER_IP,
      },
    },
    databaseHooks: {
      // Sign-in and sign-out for the audit trail. Every session is created by a verified magic link.
      session: {
        create: {
          async after(session, context) {
            // The two-factor plugin replaces the session when an administrator confirms their
            // first code. That is no sign-in.
            if (context?.path?.startsWith("/two-factor/")) return;
            logAudit("auth.signed-in", { actorId: session.userId });
          },
        },
        delete: {
          // Sessions are also deleted when they expire; only the sign-out endpoint is a sign-out.
          async after(session, context) {
            if (context?.path !== "/sign-out") return;
            logAudit("auth.signed-out", { actorId: session.userId });
          },
        },
      },
      user: {
        create: {
          // Only reached when a verified magic link belongs to an address without an
          // account; provisioned users are created by administrators directly. Only a domain
          // with a court lets users sign up, since every judge needs one. They get its court with
          // the same insert.
          async before(user) {
            const email = user.email.trim().toLowerCase();
            const courtCode = await signupCourtOf(getDb(), email);
            if (courtCode === null) return false;
            return {
              data: {
                ...user,
                email,
                name: user.name || email.split("@")[0],
                // Better Auth sends arrays as JSON, which a text[] column rejects, so pass
                // the Postgres array literal. Role names need no escaping.
                roles: `{${SELF_SIGNUP_ROLES.join(",")}}`,
                court_code: courtCode,
              },
            };
          },
          // Self sign-up: the person created their own account with the court of the domain.
          async after(user) {
            logAudit("user.created", {
              actorId: user.id,
              userId: user.id,
              selfSignup: true,
              ...(typeof user.court_code === "string" ? { courtCode: user.court_code } : {}),
            });
          },
        },
      },
    },
    plugins: [
      createTwoFactorPlugin(),
      magicLink({
        expiresIn: 300,
        storeToken: "hashed",
        // Every address gets the same answer, whether a mail goes out or not, so nobody can find
        // out this way which addresses may sign in (ADR 16). The mail is sent in the background
        // for the same reason: waiting for the mail server would make the answer slower for
        // addresses that may sign in.
        async sendMagicLink({ email, url }) {
          // Counted for every address, before anything else, so the work is the same for all.
          if (!(await takeMagicLinkAllowance(getDb(), addressKey(email, getAuthSecret())))) {
            logAudit("auth.magic-link-throttled", { actorId: ANONYMOUS_ACTOR, limit: "email" });
            return;
          }
          // The login form and callers of the public Better Auth endpoint both come here: no login
          // mail to addresses outside the user list and the allowed domains.
          if (!(await canSignIn(getDb(), email))) {
            logAudit("auth.magic-link-refused", { actorId: ANONYMOUS_ACTOR });
            return;
          }
          runInBackground(async () => {
            // An address without an account is being verified for self sign-up.
            const userId = await findUserIdByEmail(getDb(), email);
            const variant = userId ? "login" : "signup";
            await sendMagicLinkEmail({ to: email, variant, url });
            logAudit("auth.magic-link-sent", { actorId: userId ?? ANONYMOUS_ACTOR, variant });
          }, "magic link not sent");
        },
      }),
    ],
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  auth ??= createAuth();
  return auth;
}
