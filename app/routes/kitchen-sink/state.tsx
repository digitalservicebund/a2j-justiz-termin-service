import { redirect, useParams } from "react-router";

import { kitchenSinkStatePath } from "~/lib/web/paths";

import { findKitchenSinkState } from "./entries";
import { FixtureData } from "./FixtureData";

// The pages are compared with Figma without the real banner, which has an entry of its own.
export const handle = { hideCookieBanner: true };

type Params = { params: { entryId?: string; stateId?: string } };

export function loader({ params }: Params) {
  if (!findKitchenSinkState(params.entryId, params.stateId)) {
    throw new Response("Not Found", { status: 404 });
  }
  return null;
}

// A form without an action of its own posts to the current URL, which is this route here. It saves
// nothing and shows the state again. Forms and links with a target of their own, such as the login
// form, go to the real routes.
export function action({ params }: Params) {
  const found = findKitchenSinkState(params.entryId, params.stateId);
  if (!found) throw new Response("Not Found", { status: 404 });
  return redirect(kitchenSinkStatePath(found.entry.id, params.stateId ?? ""));
}

// The page of the entry, rendered as it is in the app, with the state's fixture data. The data comes
// from the entries module on the server and in the browser alike, so it is never serialized.
export default function KitchenSinkState() {
  const { entryId, stateId } = useParams();
  const found = findKitchenSinkState(entryId, stateId);
  // The loader answered 404 for anything else.
  if (!found) return null;
  const { Component } = found.entry;
  return (
    <FixtureData loaderData={found.state.loaderData} actionData={found.state.actionData}>
      <Component />
    </FixtureData>
  );
}
