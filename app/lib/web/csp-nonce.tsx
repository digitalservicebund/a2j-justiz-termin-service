import { createContext as createReactContext, useContext, type ReactNode } from "react";
import { createContext } from "react-router";

// The nonce of the Content Security Policy for this response, made by the security headers in
// server.js (ADR 17). It travels from Express through the load context (app/app.ts) to
// entry.server.tsx, which hands it to React and to every script the page renders.
export const cspNonceContext = createContext<string | undefined>(undefined);

const NonceContext = createReactContext<string | undefined>(undefined);

export function NonceProvider({ nonce, children }: { nonce?: string; children: ReactNode }) {
  return <NonceContext.Provider value={nonce}>{children}</NonceContext.Provider>;
}

// The nonce while rendering on the server. Undefined in the browser, which needs none: the scripts
// it adds itself are allowed by 'strict-dynamic'.
export function useNonce(): string | undefined {
  return useContext(NonceContext);
}
