import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { readAvailability } from "~/adapters/appointments/availability.server";
import { AppShell } from "~/components/shared/AppShell";
import { TimeField } from "~/components/shared/DateTimeField";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernButton } from "~/components/shared/kern/KernButton";
import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { KernFieldset } from "~/components/shared/kern/KernFieldset";
import { KernFormCheck } from "~/components/shared/kern/KernFormCheck";
import { KernGrid, KernGridCol } from "~/components/shared/kern/KernGrid";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { classNames, resetClassName } from "~/components/shared/kern/layout";
import { ResponseDeadlineItem } from "~/components/shared/ResponseDeadlineItem";
import { remainingOf } from "~/core/domain/availability";
import { windowKey } from "~/core/domain/availability";
import { courtName } from "~/core/domain/court/court";
import { formatRangeLong } from "~/core/domain/time/format";
import { getDb } from "~/database/database";
import { requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import {
  appointmentPath,
  confirmSelectionPath,
  OVERVIEW_PATH,
  SELECT_SLOT_PARAM,
} from "~/lib/web/paths";

import {
  preselectSlot,
  readValues,
  selectBreadcrumbs,
  selectionSearch,
  startTimeNames,
} from "./select.schema";
import { validateSelection } from "./select.validate.server";

import "./select.css";

type Params = { params: { appointmentId?: string } };

// Only an open appointment has windows to choose from: what the answers so far left of the
// proposed slots.
async function loadOpenAppointment(request: Request, { params }: Params) {
  const { user, id, appointment } = await requireOwnAppointment(request, params, {
    status: "open",
    otherwise: appointmentPath,
  });
  const availability = await readAvailability(getDb(), id);
  return {
    user,
    id,
    appointment,
    remaining: remainingOf(availability),
    minDurationMinutes: availability.minDurationMinutes,
  };
}

export async function loader({ request, params }: { request: Request } & Params) {
  const { user, appointment, remaining } = await loadOpenAppointment(request, { params });
  const search = new URL(request.url).searchParams;
  return {
    user,
    aktenzeichen: appointment.aktenzeichen,
    court: courtName(appointment.courtCode) ?? null,
    responseDeadline: appointment.responseDeadline ?? null,
    windows: remaining.map((window) => ({
      key: windowKey(window),
      label: formatRangeLong(window),
    })),
    // Going back from the review brings the earlier choice along; the page of a Zeitfenster brings
    // the Zeitfenster.
    values: preselectSlot(readValues(search), remaining, search.get(SELECT_SLOT_PARAM)),
  };
}

export async function action({ request, params }: { request: Request } & Params) {
  const { id, remaining, minDurationMinutes } = await loadOpenAppointment(request, { params });
  const values = readValues(await request.formData());

  const result = validateSelection(values, remaining, minDurationMinutes);
  if (!result.success) return data({ values, errors: result.errors }, { status: 400 });
  return redirect(confirmSelectionPath(id, selectionSearch(values)));
}

export default function OverviewSelect() {
  const {
    user,
    aktenzeichen,
    court,
    responseDeadline,
    windows,
    values: saved,
  } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  // What the user just submitted wins over the earlier choice.
  const values = result?.values ?? saved;
  const errors = result?.errors ?? {};

  return (
    <AppShell user={user} breadcrumbs={selectBreadcrumbs}>
      <FlowPage width="wide">
        {/* The Aktenzeichen takes a column of its own next to the form on wide screens. */}
        <KernGrid align="start" gapY="xl">
          <KernGridCol lg={5}>
            <KernDescriptionList column>
              <KernDescriptionListItem label="Aktenzeichen">{aktenzeichen}</KernDescriptionListItem>
              {court && <KernDescriptionListItem label="Gericht">{court}</KernDescriptionListItem>}
              <ResponseDeadlineItem day={responseDeadline} />
            </KernDescriptionList>
          </KernGridCol>

          <KernGridCol lg={7}>
            <FormStack method="post" noValidate>
              <KernHeading size="large" level={1}>
                Wählen Sie ein Datum und eine Startzeit aus
              </KernHeading>

              <KernFieldset
                id="fenster"
                legend="Zeitfenster"
                className={classNames("overview-select__fieldset", resetClassName)}
                error={errors.slot}
              >
                {windows.map(({ key, label }, index) => (
                  <KernFormCheck
                    key={key}
                    id={`fenster-${index}`}
                    type="radio"
                    label={label}
                    name="fenster"
                    value={key}
                    defaultChecked={values.slot === key}
                    invalid={Boolean(errors.slot)}
                  />
                ))}
              </KernFieldset>

              <KernFieldset
                id="startzeit"
                legend="Startzeit"
                className={classNames("overview-select__fieldset", resetClassName)}
                error={errors.start}
              >
                {/* The fieldset carries the legend and the message. */}
                <TimeField
                  label="Uhrzeit"
                  names={startTimeNames}
                  value={values}
                  invalid={Boolean(errors.start)}
                  grouped={false}
                />
              </KernFieldset>

              <FormActions>
                <KernLinkButton style="secondary" to={OVERVIEW_PATH}>
                  Abbrechen
                </KernLinkButton>
                <KernButton type="submit" disabled={pending}>
                  Weiter
                </KernButton>
              </FormActions>
            </FormStack>
          </KernGridCol>
        </KernGrid>
      </FlowPage>
    </AppShell>
  );
}
