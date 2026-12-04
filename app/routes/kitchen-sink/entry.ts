import type { ComponentType } from "react";
import type { UNSAFE_DataWithResponseInit as DataWithResponseInit } from "react-router";

// The kitchen sink shows every page of the app in each of its states, filled with fixture data, so
// that a designer can compare it with Figma. Each route that has an entry keeps it next to itself as
// `<route>.kitchen-sink.ts`, so a pull request that changes a page shows the change to its entry.

// How a state of a page relates to its design. Figma is right until a page ships, the code after.
export type DesignStatus =
  // Built from a Figma node and matching it.
  | { kind: "designed" }
  // Built without a design, or the design is missing for this state. A designer has to draw it.
  // The reason can say what is provisional.
  | { kind: "needs-design"; reason?: string }
  // Built from a Figma node, but differs from it on purpose.
  | { kind: "differs"; reason: string };

// What a loader or action answers, without the data() wrapper and without Responses such as
// redirects, which a page never renders.
type RouteData<Fn> = Fn extends (...args: never[]) => infer Result
  ? Unwrap<Awaited<Result>>
  : never;
type Unwrap<Result> = Result extends Response
  ? never
  : Result extends DataWithResponseInit<infer Data>
    ? Data
    : Result;

type RouteModule = {
  default: ComponentType;
  loader?: (...args: never[]) => unknown;
  action?: (...args: never[]) => unknown;
};

export type KitchenSinkState<Module extends RouteModule> = {
  title: string;
  // The Figma node of this state. Without it, the entry's node applies.
  figma?: string;
  status: DesignStatus;
  // The id of a part of the page that the link to the state opens and scrolls to, such as a
  // <details> that the page renders closed.
  fragment?: string;
  loaderData: RouteData<Module["loader"]>;
  // For states that a form submission leads to, such as validation errors.
  actionData?: RouteData<Module["action"]>;
};

export type KitchenSinkEntry = {
  // The URL segment of the entry in the kitchen sink.
  id: string;
  title: string;
  // The path of the real page, as in routes.ts.
  path: string;
  // The Figma node of the whole page, for states without a node of their own.
  figma?: string;
  Component: ComponentType;
  states: Record<string, KitchenSinkState<RouteModule>>;
};

// Ties the fixture data of each state to the types of the route's loader and action. Import the
// route's module as a type only: a value import would pull its loader into the client bundle.
//   import type * as route from "./welcome";
//   import Welcome from "./welcome";
//   kitchenSinkEntry<typeof route>({ id: "welcome", Component: Welcome, ..., states: { ... } })
export function kitchenSinkEntry<Module extends RouteModule>(
  entry: Omit<KitchenSinkEntry, "states"> & { states: Record<string, KitchenSinkState<Module>> },
): KitchenSinkEntry {
  return entry as KitchenSinkEntry;
}

// The Figma node of a state: its own, else the one of the page.
export function figmaNode(entry: KitchenSinkEntry, stateId: string): string | undefined {
  return entry.states[stateId]?.figma ?? entry.figma;
}
