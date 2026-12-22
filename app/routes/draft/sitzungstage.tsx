import { useEffect, useRef } from "react";
import { data, Link, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { addDraftSlots } from "~/adapters/appointments/appointments.server";
import { getCourt } from "~/adapters/users/richter.server";
import { getHearingSchedule } from "~/adapters/users/sitzungstage.server";
import { AppShell } from "~/components/shared/AppShell";
import { ErrorMessage } from "~/components/shared/ErrorMessage";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFormCheck } from "~/components/shared/kern/KernFormCheck";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { holidayAt } from "~/core/domain/court/holidays.server";
import { berlinDay, berlinInstant } from "~/core/domain/time/time-zone";
import { getDb } from "~/database/database";
import { requireOwnAppointment } from "~/lib/auth/appointment-guard.server";
import { draftPath, draftSlotsPath, OVERVIEW_PATH, SETTINGS_PATH } from "~/lib/web/paths";

import { createTerminBreadcrumbs } from "./breadcrumbs";
import { beforeDeadline, draftDeadlineDay } from "./response-deadline.server";
import {
  dayOption,
  groupProposals,
  proposeSitzungstage,
  type DayOption,
  type MonthGroup,
  type ProposedDay,
} from "./sitzungstag-proposals";
import { slotWarnings } from "./slot-warnings";
import { describeSlot } from "./slots";

import "./draft.css";
import "./sitzungstage.css";

type Params = { params: { appointmentId?: string } };

// The name of the checkboxes; each submits its day, "2027-01-05".
const DAY_FIELD = "tag";
// Names the days the judge saw the warnings for and still wants to save.
const ACKNOWLEDGEMENT_FIELD = "bestaetigt";

export const sitzungstageMessages = {
  none: "Wählen Sie mindestens einen Tag aus",
};

// The days the judge can pick for the draft, with what the page says about each.
async function offer(request: Request, params: Params["params"]) {
  const { user, appointment } = await requireOwnAppointment(request, params, {
    status: "draft",
    otherwise: OVERVIEW_PATH,
  });
  const db = getDb();
  const [schedule, courtCode] = await Promise.all([
    getHearingSchedule(db, user.id),
    getCourt(db, user.id),
  ]);
  const today = berlinDay(Temporal.Now.instant());
  const days = proposeSitzungstage(schedule, today);
  // The time slots the draft already has, by day, "10:00 bis 12:00", in order.
  const added = new Map<string, string[]>();
  for (const slot of [...appointment.slots].sort((a, b) =>
    Temporal.Instant.compare(a.start, b.start),
  )) {
    const day = berlinDay(slot.start).toString();
    added.set(day, [...(added.get(day) ?? []), describeSlot(slot).time]);
  }
  return { user, appointment, today, days, added, courtCode };
}

export async function loader({ request, params }: { request: Request } & Params) {
  const { user, appointment, today, days, added, courtCode } = await offer(request, params);
  // The draft page offers the button only when there is something to pick.
  if (days.length === 0) throw redirect(draftPath(appointment.id));
  const groups = groupProposals(days, today);
  const toOptions = (group: MonthGroup<ProposedDay>) => ({
    key: group.key,
    label: group.label,
    days: group.days.map(({ day }) =>
      dayOption(day, {
        holiday: holidayAt(courtCode, day),
        added: added.get(day.toString()) ?? [],
      }),
    ),
  });
  return {
    user,
    cancelHref: draftSlotsPath(appointment.id),
    open: groups.open.map(toOptions),
    folded: groups.folded.map(({ key, label, months }) => ({
      key,
      label,
      months: months.map(toOptions),
    })),
  };
}

// Each picked day becomes a time slot with its hours. A day that is not offered (any more) is left
// out, and so is a time slot the draft already has exactly. A day on a holiday or before the
// Rückmeldedatum ends is pointed out once; saving the same days again takes them as they are.
export async function action({ request, params }: { request: Request } & Params) {
  const { user, appointment, days, courtCode } = await offer(request, params);
  const form = await request.formData();
  const picked = new Set(form.getAll(DAY_FIELD).filter((key) => typeof key === "string"));
  const chosen = days.filter(({ day }) => picked.has(day.toString()));
  if (chosen.length === 0) {
    return data({ picked: [...picked], error: sitzungstageMessages.none }, { status: 400 });
  }

  const ranges = chosen.map(({ day, hours }) => ({
    day,
    start: berlinInstant(day.toPlainDateTime(hours.start)),
    end: berlinInstant(day.toPlainDateTime(hours.end)),
  }));

  const fingerprint = chosen.map(({ day }) => day.toString()).join(",");
  if (form.get(ACKNOWLEDGEMENT_FIELD) !== fingerprint) {
    const deadline = await draftDeadlineDay(user.id, courtCode, appointment.responseDeadline);
    const warnings = ranges.flatMap(({ day, start }) =>
      slotWarnings(day, {
        // The label of the day already names its holiday, and every day here is a Sitzungstag.
        holiday: undefined,
        sitzungstage: [],
        beforeDeadline: beforeDeadline(start, deadline),
      }).map((text) => ({ day: day.toString(), text })),
    );
    if (warnings.length > 0) {
      return data({ picked: [...picked], warnings, acknowledgement: fingerprint });
    }
  }

  const exists = ({ start, end }: { start: Temporal.Instant; end: Temporal.Instant }) =>
    appointment.slots.some((slot) => slot.start.equals(start) && slot.end.equals(end));
  const added = ranges.filter((range) => !exists(range)).map(({ start, end }) => ({ start, end }));
  if (!(await addDraftSlots(getDb(), user.id, appointment.id, added))) {
    throw redirect(OVERVIEW_PATH);
  }
  return redirect(draftSlotsPath(appointment.id));
}

const ERROR_ID = "sitzungstage-error";
const headingId = (key: string) => `monat-${key}`;

type Group = { key: string; label: string; days: DayOption[] };

function DayChecks({
  group,
  picked,
  invalid,
  labelledBy,
}: Readonly<{ group: Group; picked: ReadonlySet<string>; invalid: boolean; labelledBy: string }>) {
  return (
    <fieldset aria-labelledby={labelledBy} className="sitzungstage__days">
      {group.days.map(({ key, label }) => (
        <KernFormCheck
          key={key}
          id={`tag-${key}`}
          type="checkbox"
          name={DAY_FIELD}
          value={key}
          label={label}
          defaultChecked={picked.has(key)}
          invalid={invalid}
          aria-describedby={invalid ? ERROR_ID : undefined}
        />
      ))}
    </fieldset>
  );
}

export default function CreateTerminSitzungstage() {
  const { user, cancelHref, open, folded } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  const picked = new Set(result?.picked ?? []);
  const error = result && "error" in result ? result.error : undefined;
  const warned = result && "warnings" in result ? result : undefined;
  // A message about the picked days stands at the top of the page: the page jumps there and puts
  // the focus on it, so reading and the Tab key go on from it. Without JavaScript the page reloads
  // at the top anyway.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!result) return;
    window.scrollTo({ top: 0 });
    top.current?.focus({ preventScroll: true });
  }, [result]);
  // The accordion opens again after a rejected submit when one of its days was picked.
  const hasPick = (groups: readonly Group[]) =>
    groups.some((group) => group.days.some(({ key }) => picked.has(key)));

  return (
    <AppShell user={user} breadcrumbs={createTerminBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          {warned && (
            <input type="hidden" name={ACKNOWLEDGEMENT_FIELD} value={warned.acknowledgement} />
          )}
          <div ref={top} tabIndex={-1} className="sitzungstage__top">
            <KernStack gap="sm">
              <KernBody size="small" bold>
                Zeitfenster
              </KernBody>
              {warned && (
                <KernAlert type="warning" title="Bitte überprüfen Sie die ausgewählten Tage.">
                  <ul className="sitzungstage__warnings">
                    {warned.warnings.map(({ day, text }) => (
                      <li key={`${day} ${text}`}>
                        <a href={`#tag-${day}`} className="kern-link">
                          {text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </KernAlert>
              )}
              <KernHeading size="large" level={1}>
                Wählen Sie Ihre Zeitfenster aus
              </KernHeading>
              <KernBody className="kern-m-none">
                Die vorgeschlagenen Tage wurden aus Ihren standardmäßig angegebenen Sitzungstagen
                vorausgewählt. Bei Bedarf können Sie diese in den{" "}
                <Link to={SETTINGS_PATH} className="kern-link">
                  Einstellungen
                </Link>{" "}
                anpassen.
              </KernBody>
              {error && <ErrorMessage id={ERROR_ID}>{error}</ErrorMessage>}
            </KernStack>
          </div>

          {open.map((group) => (
            <KernStack as="section" gap="md" key={group.key} aria-labelledby={headingId(group.key)}>
              <KernHeading
                size="medium"
                level={2}
                id={headingId(group.key)}
                className="kern-m-none"
              >
                {group.label}
              </KernHeading>
              <DayChecks
                group={group}
                picked={picked}
                invalid={Boolean(error)}
                labelledBy={headingId(group.key)}
              />
            </KernStack>
          ))}

          {folded.length > 0 && (
            <div>
              {folded.map((rest) => (
                <details className="kern-accordion" key={rest.key} open={hasPick(rest.months)}>
                  <summary className="kern-accordion__header">
                    <KernHeading size="title" level={2}>
                      {rest.label}
                    </KernHeading>
                  </summary>
                  <KernStack gap="lg" className="kern-accordion__body">
                    {rest.months.map((group) => (
                      <KernStack
                        as="section"
                        gap="md"
                        key={group.key}
                        aria-labelledby={headingId(group.key)}
                      >
                        <KernHeading
                          size="medium"
                          level={3}
                          id={headingId(group.key)}
                          className="kern-m-none"
                        >
                          {group.label}
                        </KernHeading>
                        <DayChecks
                          group={group}
                          picked={picked}
                          invalid={Boolean(error)}
                          labelledBy={headingId(group.key)}
                        />
                      </KernStack>
                    ))}
                  </KernStack>
                </details>
              ))}
            </div>
          )}

          <FormActions>
            <KernLinkButton style="secondary" to={cancelHref}>
              <KernLabel>Abbrechen</KernLabel>
            </KernLinkButton>
            {/* After the warnings, saving the same days again takes them as they are. */}
            <KernButton type="submit" disabled={pending}>
              {warned ? "Trotzdem speichern" : "Speichern"}
            </KernButton>
          </FormActions>
        </FormStack>
      </FlowPage>
    </AppShell>
  );
}
