import { useRouteLoaderData } from "react-router";

import type { PilotFeature } from "../../core/domain/pilot-feature.ts";

// The id React Router gives the root route.
export const ROOT_ROUTE_ID = "root";

// The part of the root loader's data this hook reads.
type RootData = { pilotFeatures: readonly PilotFeature[] };

// Whether the signed-in user switched the pilot feature on. Off for guests, and off where the root
// loader did not run, such as in tests that do not stub it.
export function usePilotFeature(feature: PilotFeature): boolean {
  const root = useRouteLoaderData<RootData>(ROOT_ROUTE_ID);
  return root?.pilotFeatures.includes(feature) ?? false;
}
