import {
  data,
  redirect,
  useActionData,
  useFetcher,
  useLoaderData,
  useNavigation,
} from "react-router";

import { requireRole } from "~/adapters/session/session";
import {
  getNotificationSettings,
  getResponseWorkingDays,
  setNotificationSettings,
} from "~/adapters/users/richter.server";
import { AppShell } from "~/components/shared/AppShell";
import { KernBody } from "~/components/shared/kern/KernBody";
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

import { AUTOSAVE, AutoSaveForm, numberReady, timesReady } from "./auto-save-form";
import { settingsBreadcrumbs } from "./breadcrumbs";
import {
  deleteIntentId,
  DeleteSitzungstagForm,
  HoursFieldset,
  INTENT,
  OptionalLabel,
  ScheduleIntro,
  SitzungstageTable,
  USUAL_HOURS_HINT,
  USUAL_HOURS_LABEL,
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

// The delete buttons of the rows submit "delete:<id>". Each section names itself in the same field:
// "verhandlungszeiten", "notifications" or "rueckmeldung". A section saves itself while the judge
// changes it; without JavaScript its Speichern button saves it and reloads the page.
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
const notificationTexts: Record<NotificationSetting, { label: string; offHint?: string }> = {
  onFinished: {
    label: "Wenn alle Verfahrensbeteiligten geantwortet haben",
    offHint: "Ohne diese E-Mail sehen Sie das Ergebnis nur in der Übersicht.",
  },
  onEachAnswer: { label: "Bei jeder Antwort der Verfahrensbeteiligten" },
  onDeadlineReached: { label: "Wenn das Rückmeldedatum erreicht wurde" },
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
  // A save the page made by itself stays on the page; Speichern reloads it, saying what was saved.
  const done = (flag: string) =>
    formData.has(AUTOSAVE) ? data({ saved: true }) : redirect(`${SETTINGS_PATH}?${flag}`);
  if (value === HOURS) {
    const rejected = await saveHearingHours(user.id, formData);
    if (rejected) return data({ hours: rejected }, { status: 400 });
    return done(HOURS_SAVED);
  }
  if (value === NOTIFICATIONS) {
    await saveNotifications(user.id, formData);
    return done(NOTIFICATIONS_SAVED);
  }
  if (value === RESPONSE) {
    const rejected = await saveResponseWorkingDays(user.id, formData);
    if (rejected) return data({ responseWorkingDays: rejected }, { status: 400 });
    return done(RESPONSE_SAVED);
  }
  const id = deleteIntentId(value);
  if (id === undefined) throw badRequest();
  await removeSitzungstag(user.id, id);
  return redirect(SETTINGS_PATH);
}

// After the Rückmeldedatum saved itself the page stays as it is: reloading would put the stepper back
// together and take the focus from its plus or minus button.
export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: {
  formData?: FormData;
  defaultShouldRevalidate: boolean;
}) {
  return formData?.has(AUTOSAVE) && formData.get(INTENT) === RESPONSE
    ? false
    : defaultShouldRevalidate;
}

const fetcherKey = (section: string) => `einstellungen-${section}`;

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
  const hoursSave = useFetcher<typeof action>({ key: fetcherKey(HOURS) });
  const responseSave = useFetcher<typeof action>({ key: fetcherKey(RESPONSE) });
  const notificationsSave = useFetcher<typeof action>({ key: fetcherKey(NOTIFICATIONS) });
  // Without JavaScript, what the judge just typed comes back and wins over what is saved.
  const rejected =
    result && "responseWorkingDays" in result ? result.responseWorkingDays : undefined;
  const autoRejected =
    responseSave.data && "responseWorkingDays" in responseSave.data
      ? responseSave.data.responseWorkingDays
      : undefined;
  const latestHours = hoursSave.data ?? result;
  const rejectedHours = latestHours && "hours" in latestHours ? latestHours.hours : undefined;
  const responseProblem = autoRejected?.problem ?? rejected?.problem;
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
            <AutoSaveForm
              fetcher={hoursSave}
              intent={HOURS}
              savedAfterReload={hoursSaved}
              problem={Boolean(rejectedHours)}
              ready={timesReady}
              pending={pending}
            >
              <HoursFieldset
                id="verhandlungszeiten-felder"
                legend={<OptionalLabel>{USUAL_HOURS_LABEL}</OptionalLabel>}
                hint={USUAL_HOURS_HINT}
                values={rejectedHours?.values ?? hours}
                errors={rejectedHours?.errors ?? {}}
              />
            </AutoSaveForm>
            <SitzungstageTable
              rows={rows}
              editPath={sitzungstagPath}
              pending={pending}
              headingLevel={3}
            />
            <DeleteSitzungstagForm />
          </KernStack>
          <AutoSaveForm
            fetcher={responseSave}
            intent={RESPONSE}
            savedAfterReload={responseWorkingDaysSaved}
            problem={Boolean(responseProblem)}
            ready={numberReady}
            pending={pending}
          >
            <KernStack gap="md" align="start">
              <KernHeading size="medium" level={2} id="rueckmeldedatum">
                Rückmeldedatum
              </KernHeading>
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
              {/* A problem found while saving by itself leaves the field as typed. */}
              <ResponseWorkingDaysStepper
                error={responseProblem}
                value={rejected?.value ?? String(responseWorkingDays)}
              />
            </KernStack>
          </AutoSaveForm>
          <AutoSaveForm
            fetcher={notificationsSave}
            intent={NOTIFICATIONS}
            savedAfterReload={notificationsSaved}
            problem={false}
            pending={pending}
          >
            <KernStack gap="md" align="start">
              <KernHeading size="medium" level={2} id="benachrichtigungen">
                E-Mail-Benachrichtigungen
              </KernHeading>
              <KernBody className="kern-m-none">
                Wählen Sie, wann wir Ihnen zu Ihren Terminanfragen eine E-Mail schicken. Das gilt
                auch für Terminanfragen, die schon laufen.
              </KernBody>
              <fieldset className="kern-fieldset settings__checks">
                <legend className="kern-sr-only">E-Mail-Benachrichtigungen</legend>
                <KernStack gap="md" className="kern-fieldset__body">
                  {NOTIFICATION_SETTINGS.map((setting) => {
                    const { label, offHint } = notificationTexts[setting];
                    const id = `benachrichtigung-${notificationValues[setting]}`;
                    const off = offHint && !notifications[setting] ? offHint : undefined;
                    return (
                      <div key={setting}>
                        <KernFormCheck
                          id={id}
                          type="checkbox"
                          name={NOTIFICATION_FIELD}
                          value={notificationValues[setting]}
                          label={label}
                          defaultChecked={notifications[setting]}
                          aria-describedby={off ? `${id}-aus` : undefined}
                        />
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
            </KernStack>
          </AutoSaveForm>
        </KernStack>
      </SidebarPage>
    </AppShell>
  );
}
