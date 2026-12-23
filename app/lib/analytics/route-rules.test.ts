// @vitest-environment node
import type { RouteConfigEntry } from "@react-router/dev/routes";
import { describe, expect, it } from "vitest";

import routes from "../../routes.ts";
import { BASE_PATH } from "../web/base-path.ts";
import { ROUTE_RULES } from "./route-rules.ts";
import { scrubText } from "./scrub-urls.ts";

function pathsOf(entries: RouteConfigEntry[], parent = ""): string[] {
  return entries.flatMap(({ path = "", children }) => {
    const full = [parent, path].filter(Boolean).join("/");
    return children ? pathsOf(children, full) : [full];
  });
}

const parametersOf = (path: string) =>
  path
    .split("/")
    .filter((segment) => /^[:*]/.test(segment))
    .map((segment) => segment.replace(/^:/, ""));

// Fails for a new route until someone decides in route-rules.ts what PostHog may see of it.
describe("route rules", () => {
  const paths = pathsOf(routes);

  it("has a rule for every route, and none for a route that is gone", () => {
    expect(Object.keys(ROUTE_RULES).toSorted()).toEqual([...new Set(paths)].toSorted());
  });

  it.each(paths)("decides on every parameter of /%s", (path) => {
    expect(Object.keys(ROUTE_RULES[path] ?? {}).toSorted()).toEqual(parametersOf(path).toSorted());
  });

  it.each(paths)("sends only what the rule of /%s keeps", (path) => {
    const url = path.replaceAll(/:(\w+)/g, "value-of-$1").replaceAll("*", "value-of-splat");
    const expected = path.replaceAll(/:(\w+)/g, (parameter, name: string) =>
      ROUTE_RULES[path]?.[name] === "keep" ? `value-of-${name}` : parameter,
    );
    // A splat route can lose to a more specific one, as in the app. The value is gone either way.
    if (path.endsWith("*")) {
      expect(scrubText(`${BASE_PATH}/${url}`)).not.toContain("value-of");
    } else {
      expect(scrubText(`${BASE_PATH}/${url}`)).toBe(`${BASE_PATH}/${expected}`);
    }
  });
});
