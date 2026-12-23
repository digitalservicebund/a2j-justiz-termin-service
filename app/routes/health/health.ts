import type { LoaderFunction } from "react-router";

// Kubernetes' liveness and startup probe: answers as long as the server handles requests. It checks
// no database or other service on purpose, so an outage there does not restart every pod. The
// readiness probe is /health/ready (app/lib/infra/shutdown.ts).
export const loader: LoaderFunction = async () => {
  return Response.json({ status: "ok" });
};
