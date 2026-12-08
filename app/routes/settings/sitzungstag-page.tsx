import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireRole } from "~/adapters/session/session";
import {
  addSitzungstag,
  listSitzungstage,
  updateSitzungstag,
} from "~/adapters/users/sitzungstage.server";
import { AppShell } from "~/components/shared/AppShell";
import type { BreadcrumbItem } from "~/components/shared/Breadcrumb";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFieldset } from "~/components/shared/kern/KernFieldset";
import { KernFormCheck } from "~/components/shared/kern/KernFormCheck";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { SidebarPage } from "~/components/shared/SidebarPage";
import { WEEKDAYS } from "~/core/domain/sitzungstag";
import { formatIsoWeekday } from "~/core/domain/time/format";
import { getDb } from "~/database/database";
import { NEW_ITEM, SETTINGS_PATH, SETUP_PATH } from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import { settingsBreadcrumbs, setupBreadcrumbs } from "./breadcrumbs";
import { HoursFieldset, OptionalLabel, SCHEDULE_INTRO } from "./hearing-schedule";
import {
  emptySitzungstag,
  parseSitzungstagForm,
  toSitzungstagInput,
  validateSitzungstag,
  type SitzungstagErrors,
  type SitzungstagInput,
} from "./schema";

// The page of one Sitzungstag. The settings and the setup (Einrichtung) both show it, each with its
// own layout, and come back to their own page after it.
export type SitzungstagContext = "settings" | "setup";

const backPaths: Record<SitzungstagContext, string> = {
  settings: SETTINGS_PATH,
  setup: SETUP_PATH,
};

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

type LoaderData = Awaited<ReturnType<typeof sitzungstagLoader>>;

const breadcrumbs: Record<SitzungstagContext, BreadcrumbItem[]> = {
  settings: settingsBreadcrumbs,
  setup: setupBreadcrumbs,
};

const kickers: Record<SitzungstagContext, string> = {
  settings: "Einstellungen",
  setup: "Einrichtung",
};

export function SitzungstagPage() {
  const { user, context, values: saved } = useLoaderData<LoaderData>();
  const result = useActionData<ActionResult>();
  const pending = useNavigation().state !== "idle";

  // What the user just submitted wins over the saved Sitzungstag.
  const values = result?.values ?? saved;
  const errors = result?.errors ?? {};

  const form = (
    <FormStack method="post" noValidate>
      <KernStack gap="sm">
        <KernBody size="small" bold>
          {kickers[context]}
        </KernBody>
        <KernHeading size="large" level={1}>
          An welchem Tag und zu welchen Zeiten verhandeln Sie üblicherweise?
        </KernHeading>
      </KernStack>

      <KernBody>{SCHEDULE_INTRO}</KernBody>

      <KernFieldset id="weekday" legend="Sitzungstag" error={errors.weekday ?? errors.sameWeekday}>
        {WEEKDAYS.map((weekday) => (
          <KernFormCheck
            key={weekday}
            id={`weekday-${weekday}`}
            type="radio"
            name="weekday"
            value={String(weekday)}
            label={formatIsoWeekday(weekday)}
            invalid={Boolean(errors.weekday ?? errors.sameWeekday)}
            defaultChecked={values.weekday === String(weekday)}
          />
        ))}
      </KernFieldset>

      <HoursFieldset
        id="abweichende-verhandlungszeiten"
        legend={<OptionalLabel>Abweichende Verhandlungszeiten</OptionalLabel>}
        values={values}
        errors={errors}
      />

      <FormActions>
        <KernLinkButton style="secondary" to={backPaths[context]}>
          <KernLabel>Abbrechen</KernLabel>
        </KernLinkButton>
        <KernButton type="submit" disabled={pending}>
          Speichern
        </KernButton>
      </FormActions>
    </FormStack>
  );

  return (
    <AppShell user={user} breadcrumbs={breadcrumbs[context]}>
      {context === "setup" ? (
        <FlowPage width="content" spacing="form">
          {form}
        </FlowPage>
      ) : (
        <SidebarPage current="settings" user={user} tone="form">
          <div className="kern-pb-xl">{form}</div>
        </SidebarPage>
      )}
    </AppShell>
  );
}
