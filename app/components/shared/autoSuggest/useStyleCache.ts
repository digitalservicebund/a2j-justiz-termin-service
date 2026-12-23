import createCache, { type EmotionCache } from "@emotion/cache";
import { useMemo } from "react";

import { useNonce } from "~/lib/web/csp-nonce";

// The key Emotion uses without a cache of its own, so the browser takes over the styles the server
// wrote into the page.
const KEY = "css";

let browserCache: EmotionCache | undefined;

// The nonce of the page in the browser, from the scripts the server wrote. Browsers hide it from
// the attribute once the page has loaded, but keep it in the property.
function browserNonce(): string | undefined {
  return document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || undefined;
}

// react-select styles itself with Emotion, which writes <style> elements, on the server and in the
// browser. The CSP lets them in only with the page's nonce (ADR 17), which this cache puts on them.
// The server needs a new cache for every page, or it leaves out the styles an earlier page wrote.
function styleCache(serverNonce: string | undefined): EmotionCache {
  if (typeof document === "undefined") return createCache({ key: KEY, nonce: serverNonce });
  browserCache ??= createCache({ key: KEY, nonce: browserNonce() });
  return browserCache;
}

export function useStyleCache(): EmotionCache {
  const nonce = useNonce();
  return useMemo(() => styleCache(nonce), [nonce]);
}
