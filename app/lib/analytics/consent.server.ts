import { createCookie } from "react-router";

import { requireEnv } from "../infra/env.ts";
import { BASE_PATH } from "../web/base-path.ts";

// Other applications share the domain, so the cookie carries this app's name and path (ADR 15,
// "Separate from other applications"). Only the server reads it: the pages get the answer from
// their loaders.
const consentCookie = createCookie("jts.analytics-consent", {
  path: BASE_PATH,
  maxAge: 60 * 60 * 24 * 365,
  httpOnly: true,
  sameSite: "lax",
});

// Whether the person agreed to analytics. Undefined until they answer.
export async function getConsent(request: Request): Promise<boolean | undefined> {
  const value: unknown = await consentCookie.parse(request.headers.get("Cookie"));

  if (typeof value !== "boolean") {
    return undefined;
  }

  return value;
}

// The Set-Cookie header that stores the answer.
export async function consentCookieHeader(consent: boolean): Promise<string> {
  const secure = requireEnv("BASE_URL").startsWith("https:");
  return consentCookie.serialize(consent, { secure });
}
