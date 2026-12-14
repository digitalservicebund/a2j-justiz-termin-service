import { data, Form, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireRole } from "~/adapters/session/session";
import {
  getNotificationSettings,
  getResponseWorkingDays,
  setNotificationSettings,
} from "~/adapters/users/richter.server";
import { AppShell } from "~/components/shared/AppShell";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFormCheck } from "~/components/shared/kern/KernFormCheck";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernStack } from "~/components/shared/kern/KernStack";
import { SidebarPage } from "~/components/shared/SidebarPage";
import {
  NOTIFICATION_SETTINGS,
  type NotificationSetting,
  type NotificationSettings,
} from "~/core/domain/notification-settings";
import { getDb } from "~/database/database";
import { logAudit } from "~/lib/infra/logging";
import { SETTINGS_PATH, sitzungstagPath } from "~/lib/web/paths";
import { badRequest } from "~/lib/web/responses";

import { settingsBreadcrumbs } from "./breadcrumbs";
import {
  deleteIntentId,
  DeleteSitzungstagForm,
  HoursFieldset,
  INTENT,
  OptionalLabel,
  ScheduleIntro,
  SitzungstageTable,
} from "./hearing-schedule";
import {
  loadHearingSchedule,
  removeSitzungstag,
  saveHearingHours,
} from "./hearing-schedule.server";
import { ResponseWorkingDaysStepper } from "./response-working-days";
import { saveResponseWorkingDays } from "./response-working-days.server";

import "./settings.css";

export async function loader({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  const search = new URL(request.url).searchParams;
  return {
    user,
    ...(await loadHearingSchedule(user.id)),
    hoursSaved: search.has(HOURS_SAVED),
    notifications: await getNotificationSettings(getDb(), user.id),
    notificationsSaved: search.has(NOTIFICATIONS_SAVED),
    responseWorkingDays: await getResponseWorkingDays(getDb(), user.id),
    responseWorkingDaysSaved: search.has(RESPONSE_SAVED),
  };
}

// The delete buttons of the rows submit "delete:<id>", the button of the Verhandlungszeiten
// "verhandlungszeiten", the one of the e-mail notifications "notifications" and the one of the
// Rückmeldedatum "rueckmeldung". It works without JavaScript.
const HOURS = "verhandlungszeiten";
// Set after the Verhandlungszeiten were saved, so the page can say so.
const HOURS_SAVED = "verhandlungszeiten-gespeichert";
const NOTIFICATIONS = "notifications";
const RESPONSE = "rueckmeldung";
// Set after the number of working days was saved, so the page can say so.
const RESPONSE_SAVED = "rueckmeldung-gespeichert";
// The checkboxes of the e-mail notifications, one value per notification that is switched on.
const NOTIFICATION_FIELD = "benachrichtigung";
// Set after the e-mail notifications were saved, so the page can say so.
const NOTIFICATIONS_SAVED = "benachrichtigungen-gespeichert";

// The value of the checkbox of each notification.
const notificationValues: Record<NotificationSetting, string> = {
  onFinished: "abgeschlossen",
  onEachAnswer: "jede-antwort",
  onDeadlineReached: "rueckmeldedatum-erreicht",
};

// offHint: shown while the saved setting is off.
const notificationTexts: Record<
  NotificationSetting,
  { label: string; hint?: string; offHint?: string }
> = {
  onFinished: {
    label: "E-Mail, wenn eine Terminanfrage abgeschlossen ist",
    hint: "Alle Beteiligten haben geantwortet oder es gibt kein gemeinsames Zeitfenster mehr.",
    offHint: "Ohne diese E-Mail sehen Sie das Ergebnis nur in der Übersicht.",
  },
  onEachAnswer: { label: "E-Mail bei jeder Antwort einer beteiligten Person" },
  onDeadlineReached: { label: "Benachrichtigung, wenn das Rückmeldedatum erreicht wurde" },
};

// The name of each notification in the audit log.
const auditNames: Record<NotificationSetting, string> = {
  onFinished: "on-finished",
  onEachAnswer: "on-each-answer",
  onDeadlineReached: "on-deadline-reached",
};

// Stores exactly the checked notifications and records each setting that changed.
async function saveNotifications(userId: string, formData: FormData) {
  const checked = formData.getAll(NOTIFICATION_FIELD);
  const values = Object.values(notificationValues);
  if (!checked.every((value) => typeof value === "string" && values.includes(value))) {
    throw badRequest();
  }
  const settings = Object.fromEntries(
    NOTIFICATION_SETTINGS.map((setting) => [
      setting,
      checked.includes(notificationValues[setting]),
    ]),
  ) as NotificationSettings;
  const db = getDb();
  const before = await getNotificationSettings(db, userId);
  await setNotificationSettings(db, userId, settings);
  for (const setting of NOTIFICATION_SETTINGS) {
    if (settings[setting] !== before[setting]) {
      logAudit("notification-setting.changed", {
        actorId: userId,
        setting: auditNames[setting],
        previous: before[setting],
        enabled: settings[setting],
      });
    }
  }
}

export async function action({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  const formData = await request.formData();
  const value = formData.get(INTENT);
  if (value === HOURS) {
    const rejected = await saveHearingHours(user.id, formData);
    if (rejected) return data({ hours: rejected }, { status: 400 });
    return redirect(`${SETTINGS_PATH}?${HOURS_SAVED}`);
  }
  if (value === NOTIFICATIONS) {
    await saveNotifications(user.id, formData);
    return redirect(`${SETTINGS_PATH}?${NOTIFICATIONS_SAVED}`);
  }
  if (value === RESPONSE) {
    const rejected = await saveResponseWorkingDays(user.id, formData);
    if (rejected) return data({ responseWorkingDays: rejected }, { status: 400 });
    return redirect(`${SETTINGS_PATH}?${RESPONSE_SAVED}`);
  }
  const id = deleteIntentId(value);
  if (id === undefined) throw badRequest();
  await removeSitzungstag(user.id, id);
  return redirect(SETTINGS_PATH);
}

export default function Settings() {
  const {
    user,
    hours,
    hoursSaved,
    rows,
    notifications,
    notificationsSaved,
    responseWorkingDays,
    responseWorkingDaysSaved,
  } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  // What the judge just typed wins over what is saved.
  const rejected =
    result && "responseWorkingDays" in result ? result.responseWorkingDays : undefined;
  const rejectedHours = result && "hours" in result ? result.hours : undefined;
  return (
    <AppShell user={user} breadcrumbs={settingsBreadcrumbs}>
      <SidebarPage current="settings" user={user} spacing="roomy" tone="form">
        <KernStack gap="xl" align="start" className="settings">
          <KernHeading size="medium" level={1} className="kern-sr-only">
            Einstellungen
          </KernHeading>
          <KernStack as="section" gap="lg" align="start" aria-labelledby="verhandlungszeiten">
            <KernHeading size="medium" level={2} id="verhandlungszeiten" className="kern-m-none">
              Verhandlungszeiten und Sitzungstage
            </KernHeading>
            <ScheduleIntro />
            {hoursSaved && !rejectedHours && (
              <KernAlert type="success" title="Ihre Verhandlungszeiten wurden gespeichert." />
            )}
            <Form method="post" className="kern-w-full" noValidate>
              <KernStack gap="md" align="start">
                <HoursFieldset
                  id="verhandlungszeiten-felder"
                  legend={<OptionalLabel>Verhandlungszeiten</OptionalLabel>}
                  values={rejectedHours?.values ?? hours}
                  errors={rejectedHours?.errors ?? {}}
                />
                <KernButton type="submit" name={INTENT} value={HOURS} disabled={pending}>
                  Speichern
                </KernButton>
              </KernStack>
            </Form>
            <SitzungstageTable
              rows={rows}
              editPath={sitzungstagPath}
              pending={pending}
              headingLevel={3}
            />
            <DeleteSitzungstagForm />
          </KernStack>
          <Form method="post" className="kern-w-full" noValidate>
            <KernStack gap="md" align="start">
              <KernHeading size="medium" level={2} id="rueckmeldedatum">
                Rückmeldedatum
              </KernHeading>
              {responseWorkingDaysSaved && !rejected && (
                <KernAlert type="success" title="Ihr Rückmeldedatum wurde gespeichert." />
              )}
              <KernBody className="kern-m-none">
                Verfahrensbeteiligte werden am letzten Tag daran erinnert, ihre Verfügbarkeiten zu
                teilen.
              </KernBody>
              <KernBody className="kern-m-none">
                Wenn Sie eine Terminanfrage erstellen, schlagen wir als Rückmeldedatum den letzten
                dieser Tage vor, heute mitgezählt. Wochenenden und Feiertage am Gericht zählen nicht
                mit.
              </KernBody>
              <KernBody className="kern-m-none">
                Bei der Erstellung der Terminanfrage können Sie das Rückmeldedatum auch individuell
                anpassen.
              </KernBody>
              <ResponseWorkingDaysStepper
                error={rejected?.problem}
                value={rejected?.value ?? String(responseWorkingDays)}
              />
              <KernButton type="submit" name={INTENT} value={RESPONSE} disabled={pending}>
                Speichern
              </KernButton>
            </KernStack>
          </Form>
          <Form method="post" className="kern-w-full" noValidate>
            <KernStack gap="md" align="start">
              <KernHeading size="medium" level={2} id="benachrichtigungen">
                E-Mail-Benachrichtigungen
              </KernHeading>
              {notificationsSaved && (
                <KernAlert
                  type="success"
                  title="Ihre E-Mail-Benachrichtigungen wurden gespeichert."
                />
              )}
              <KernBody className="kern-m-none">
                Wählen Sie, wann wir Ihnen zu Ihren Terminanfragen eine E-Mail schicken. Das gilt
                auch für Terminanfragen, die schon laufen.
              </KernBody>
              <fieldset className="kern-fieldset settings__checks">
                <legend className="kern-sr-only">E-Mail-Benachrichtigungen</legend>
                <KernStack gap="md" className="kern-fieldset__body">
                  {NOTIFICATION_SETTINGS.map((setting) => {
                    const { label, hint, offHint } = notificationTexts[setting];
                    const id = `benachrichtigung-${notificationValues[setting]}`;
                    const off = offHint && !notifications[setting] ? offHint : undefined;
                    const describedBy = [hint && `${id}-hint`, off && `${id}-aus`]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <div key={setting}>
                        <KernFormCheck
                          id={id}
                          type="checkbox"
                          name={NOTIFICATION_FIELD}
                          value={notificationValues[setting]}
                          label={label}
                          defaultChecked={notifications[setting]}
                          aria-describedby={describedBy || undefined}
                        />
                        {hint && (
                          <p className="kern-hint" id={`${id}-hint`}>
                            {hint}
                          </p>
                        )}
                        {off && (
                          <p className="kern-hint settings__off" id={`${id}-aus`}>
                            {off}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </KernStack>
              </fieldset>
              <KernButton type="submit" name={INTENT} value={NOTIFICATIONS} disabled={pending}>
                Speichern
              </KernButton>
            </KernStack>
          </Form>
        </KernStack>
      </SidebarPage>
    </AppShell>
  );
}
