import { Outlet, type createRoutesStub } from "react-router";

import type { PilotFeature } from "~/core/domain/pilot-feature";
import { ROOT_ROUTE_ID } from "~/lib/web/pilot-features";

type StubRoutes = Parameters<typeof createRoutesStub>[0];

// Puts the routes of a stub below a root route whose loader answers with these pilot features, as
// the real root loader does for the signed-in user. Without it, usePilotFeature() is always off.
//   createRoutesStub(withPilotFeatures(["native-date-time"], [{ path: "/", Component: Page }]))
export function withPilotFeatures(features: PilotFeature[], routes: StubRoutes): StubRoutes {
  return [
    {
      id: ROOT_ROUTE_ID,
      loader: () => ({ pilotFeatures: features }),
      Component: Outlet,
      children: routes,
    },
  ];
}
