// The kitchen sink is for development and staging only. It is off unless KITCHEN_SINK_ENABLED is
// "true", so production answers 404 as for any unknown page.
export function requireKitchenSink(): void {
  if (process.env.KITCHEN_SINK_ENABLED !== "true") {
    throw new Response("Not Found", { status: 404 });
  }
}
