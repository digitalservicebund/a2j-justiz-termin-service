import { data, redirect } from "react-router";

import { requireRole } from "~/adapters/session/session";
import {
  addSitzungstag,
  listSitzungstage,
  updateSitzungstag,
} from "~/adapters/users/sitzungstage.server";
import { getDb } from "~/database/database";
import { NEW_ITEM } from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import {
  emptySitzungstag,
  parseSitzungstagForm,
  toSitzungstagInput,
  validateSitzungstag,
  type SitzungstagErrors,
  type SitzungstagInput,
} from "./schema";
import { backPaths } from "./sitzungstag-page";

// The loader and action of the page of one Sitzungstag, in the settings or in the setup
// (Einrichtung). Each comes back to its own page.
export type SitzungstagContext = "settings" | "setup";

type Args = { request: Request; params: { sitzungstagId?: string } };

// The judge's Sitzungstage, and the one the page edits. A new one has none, and an id the judge
// does not have is not found.
async function load({ request, params }: Args) {
  const user = await requireRole(request, "richter");
  const isNew = params.sitzungstagId === NEW_ITEM;
  const all = await listSitzungstage(getDb(), user.id);
  const current = all.find(({ id }) => id === params.sitzungstagId);
  if (!isNew && !current) throw notFound();
  return { user, current, others: all.filter((entry) => entry !== current) };
}

export async function sitzungstagLoader(args: Args, context: SitzungstagContext) {
  const { user, current } = await load(args);
  return { user, context, values: current ? toSitzungstagInput(current) : emptySitzungstag };
}

type ActionResult = { values: SitzungstagInput; errors: SitzungstagErrors };

export async function sitzungstagAction(args: Args, context: SitzungstagContext) {
  const { user, current, others } = await load(args);
  const values = parseSitzungstagForm(await args.request.formData());
  const result = validateSitzungstag(values, others);
  if (!result.success) {
    return data({ values, errors: result.errors } satisfies ActionResult, { status: 400 });
  }

  const db = getDb();
  if (current) {
    if (!(await updateSitzungstag(db, user.id, current.id, result.entry))) throw notFound();
  } else {
    await addSitzungstag(db, user.id, result.entry);
  }
  return redirect(backPaths[context]);
}
