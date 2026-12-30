// How long a health check's result is reused. Within it, further requests get the last result
// instead of a new check, so flooding a health endpoint cannot flood the database, the mail server
// or the broker behind it.
export const THROTTLE_MS = 1000;

type Result = { status: number; body: unknown };

// Wraps a health check so it runs at most once per THROTTLE_MS. Requests that come while a check
// runs wait for it, and requests within THROTTLE_MS after it finished get its result. The window
// starts when the check finishes, so a slow check (an unreachable server) still runs only once at a
// time. The result is kept per process, so each pod checks on its own.
export function throttle(
  check: () => Promise<Response>,
  now: () => number = () => performance.now(),
): () => Promise<Response> {
  let pending: Promise<Result> | undefined;
  let last: { result: Result; at: number } | undefined;

  return async () => {
    if (last && now() - last.at < THROTTLE_MS) return toResponse(last.result);
    pending ??= run(check).then((result) => {
      last = { result, at: now() };
      pending = undefined;
      return result;
    });
    return toResponse(await pending);
  };
}

// A Response's body can be read only once, so the result is kept as data and each request gets a
// new Response.
async function run(check: () => Promise<Response>): Promise<Result> {
  const response = await check();
  return { status: response.status, body: await response.json() };
}

function toResponse({ status, body }: Result): Response {
  return Response.json(body, { status });
}
