import { consentCookieHeader } from "~/lib/analytics/consent.server";

// The cookies of a person who answered the cookie banner and whose browser holds a PostHog cookie.
// PostHog's cookie can still be there after a no.
export async function analyticsCookies(consent: boolean, browserId: string): Promise<string> {
  const consentCookie = (await consentCookieHeader(consent)).split(";")[0];
  const posthogCookie = encodeURIComponent(JSON.stringify({ distinct_id: browserId }));
  return `${consentCookie}; ph_jts=${posthogCookie}`;
}
