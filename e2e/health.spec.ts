import { BASE_PATH, expect, test } from "./fixtures.ts";

test("the RabbitMQ health check logs in to the broker", async ({ request }) => {
  const response = await request.get(`${BASE_PATH}/health/rabbitmq`);
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("a second request within a second gets the last result of the database check", async ({
  request,
}) => {
  const first = await request.get(`${BASE_PATH}/health/database`);
  const second = await request.get(`${BASE_PATH}/health/database`);

  expect(first.status()).toBe(200);
  // The same database time means the second request ran no query of its own.
  expect(await second.json()).toEqual(await first.json());
});
