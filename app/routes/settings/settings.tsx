import { data, Form, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireRole } from "~/adapters/session/session";
import { listPilotFeatures, setPilotFeatures } from "~/adapters/users/pilot-features.server";
import {
  getCourt,
  getNotificationSettings,
  getResponseWorkingDays,
  setNotificationSettings,
  setResponseWorkingDays,
} from "~/adapters/users/richter.server";
import { deleteSitzungstag, listSitzungstage } from "~/adapters/users/sitzungstage.server";
import { AppShell } from "~/components/shared/AppShell";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernFormCheck } from "~/components/shared/kern/KernFormCheck";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import {
  KernCell,
  KernColumn,
  KernRow,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "~/components/shared/kern/KernTable";
import { SidebarPage } from "~/components/shared/SidebarPage";
import { courtName } from "~/core/domain/court/court";
import {
  NOTIFICATION_SETTINGS,
  type NotificationSetting,
  type NotificationSettings,
} from "~/core/domain/notification-settings";
import { isPilotFeature, PILOT_FEATURES, type PilotFeature } from "~/core/domain/pilot-feature";
import { parseResponseWorkingDays } from "~/core/domain/response-deadline";
import { formatIsoWeekday, formatTimeOfDay } from "~/core/domain/time/format";
import { getDb } from "~/database/database";
import { logAudit } from "~/lib/infra/logging";
import { courtMessages } from "~/lib/web/court-form";
import { NEW_ITEM, SETTINGS_PATH, sitzungstagPath } from "~/lib/web/paths";
import { badRequest, notFound } from "~/lib/web/responses";

import { settingsBreadcrumbs } from "./breadcrumbs";

import "./settings.css";

export async function loader({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  const sitzungstage = await listSitzungstage(getDb(), user.id);
  const search = new URL(request.url).searchParams;
  return {
    user,
    // Only administrators assign the court, so the page just names it.
    court: courtName(await getCourt(getDb(), user.id)) ?? null,
    pilotFeatures: await listPilotFeatures(getDb(), user.id),
    pilotSaved: search.has(PILOT_SAVED),
    notifications: await getNotificationSettings(getDb(), user.id),
    notificationsSaved: search.has(NOTIFICATIONS_SAVED),
    responseWorkingDays: await getResponseWorkingDays(getDb(), user.id),
    responseWorkingDaysSaved: search.has(RESPONSE_SAVED),
    rows: sitzungstage.map(({ id, weekday, start, end }) => ({
      id,
      weekday: formatIsoWeekday(weekday),
      times: `${formatTimeOfDay(start)} bis ${formatTimeOfDay(end)}`,
    })),
  };
}

// The delete buttons of the rows submit "delete:<id>", the button of the pilot features "pilot",
// the one of the e-mail notifications "notifications" and the one of the Rückmeldedatum
// "rueckmeldung". It works without JavaScript.
const INTENT = "intent";
const DELETE = "delete:";
const PILOT = "pilot";
const NOTIFICATIONS = "notifications";
const RESPONSE = "rueckmeldung";
// The field of the number of working days until the Rückmeldedatum.
const RESPONSE_FIELD = "werktage";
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

// The checkboxes of the pilot features, one value per feature that is switched on.
const PILOT_FIELD = "pilotfunktion";
// Set after the pilot features were saved, so the page can say so.
const PILOT_SAVED = "pilotfunktionen-gespeichert";

const pilotFeatureTexts: Record<PilotFeature, { label: string; hint: string }> = {
  "native-date-time": {
    label: "Datum und Uhrzeit mit der Auswahl Ihres Browsers eingeben",
    hint: "Statt Tag, Monat, Jahr, Stunde und Minute einzeln einzutippen, nutzen Sie die Datums- und Uhrzeitauswahl Ihres Browsers.",
  },
  "min-duration": {
    label: "Mindestdauer der Verhandlung angeben",
    hint: "Beim Anlegen eines Termins geben Sie an, wie lang ein vorgeschlagenes Zeitfenster mindestens sein muss. Die Beteiligten können dann nur Zeitfenster dieser Länge auswählen.",
  },
};

// Switches on exactly the checked features and records each one that changed.
async function savePilotFeatures(userId: string, formData: FormData) {
  const checked = formData.getAll(PILOT_FIELD);
  if (!checked.every((value) => typeof value === "string" && isPilotFeature(value))) {
    throw badRequest();
  }
  const features = PILOT_FEATURES.filter((feature) => checked.includes(feature));
  const db = getDb();
  const before = await listPilotFeatures(db, userId);
  await setPilotFeatures(db, userId, features);
  for (const feature of PILOT_FEATURES) {
    const enabled = features.includes(feature);
    if (enabled !== before.includes(feature)) {
      logAudit("pilot-feature.changed", { actorId: userId, feature, enabled });
    }
  }
}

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

// Stores the number of working days until the Rückmeldedatum, or says what is wrong with it.
async function saveResponseWorkingDays(userId: string, formData: FormData) {
  const value = formData.get(RESPONSE_FIELD);
  const parsed = parseResponseWorkingDays(typeof value === "string" ? value : "");
  if (parsed.problem !== undefined) {
    return { value: typeof value === "string" ? value : "", problem: parsed.problem };
  }
  const db = getDb();
  const before = await getResponseWorkingDays(db, userId);
  await setResponseWorkingDays(db, userId, parsed.days);
  if (parsed.days !== before) {
    logAudit("response-working-days.changed", {
      actorId: userId,
      previous: before,
      days: parsed.days,
    });
  }
  return undefined;
}

export async function action({ request }: { request: Request }) {
  const user = await requireRole(request, "richter");
  const formData = await request.formData();
  const value = formData.get(INTENT);
  if (value === PILOT) {
    await savePilotFeatures(user.id, formData);
    return redirect(`${SETTINGS_PATH}?${PILOT_SAVED}`);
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
  if (typeof value !== "string" || !value.startsWith(DELETE) || value === DELETE) {
    throw badRequest();
  }
  const deleted = await deleteSitzungstag(getDb(), user.id, value.slice(DELETE.length));
  if (!deleted) throw notFound();
  return redirect(SETTINGS_PATH);
}

export default function Settings() {
  const {
    user,
    rows,
    court,
    pilotFeatures,
    pilotSaved,
    notifications,
    notificationsSaved,
    responseWorkingDays,
    responseWorkingDaysSaved,
  } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  // What the judge just typed wins over the saved number.
  const rejected = result?.responseWorkingDays;
  return (
    <AppShell user={user} breadcrumbs={settingsBreadcrumbs}>
      <SidebarPage current="settings" user={user} spacing="roomy">
        <KernStack gap="xl" align="start" className="settings">
          <KernHeading size="medium" level={1} className="kern-sr-only">
            Einstellungen
          </KernHeading>
          <KernStack as="section" gap="sm" align="start" aria-labelledby="gericht">
            <KernHeading size="medium" level={2} id="gericht" className="kern-m-none">
              Gericht
            </KernHeading>
            <KernBody className="kern-m-none">
              {court
                ? `Ihr Gericht: ${court}. Änderungen nimmt die Administration vor.`
                : courtMessages.none}
            </KernBody>
          </KernStack>
          <Form method="post" className="kern-w-full">
            <KernStack gap="md" align="start" className="kern-mb-md">
              <KernHeading size="medium" level={2}>
                Sitzungstage und reguläre Verhandlungszeiten
              </KernHeading>
              <KernLinkButton style="secondary" to={sitzungstagPath(NEW_ITEM)}>
                <KernIcon name="add" />
                <KernLabel>Sitzungstag hinzufügen</KernLabel>
              </KernLinkButton>
            </KernStack>
            <KernTable
              caption="Sitzungstage und reguläre Verhandlungszeiten"
              hideCaption
              striped={rows.length > 0}
              className="settings__table kern-w-full"
            >
              <KernTableHead>
                <KernRow>
                  <KernColumn>Sitzungstag</KernColumn>
                  <KernColumn>Reguläre Verhandlungszeiten</KernColumn>
                  <KernColumn variant="action">Aktionen</KernColumn>
                </KernRow>
              </KernTableHead>
              <KernTableBody>
                {rows.length === 0 ? (
                  <KernRow>
                    <KernCell colSpan={3} className="settings__empty">
                      Sie haben keine Sitzungstage hinzugefügt.
                    </KernCell>
                  </KernRow>
                ) : (
                  rows.map(({ id, weekday, times }) => {
                    const label = `Sitzungstag ${weekday}, ${times}`;
                    return (
                      <KernRow key={id}>
                        <KernCell>{weekday}</KernCell>
                        <KernCell className="settings__times">{times}</KernCell>
                        <KernCell variant="action">
                          <KernCluster wrap={false} gap="sm" justify="end">
                            <KernLinkButton
                              style="tertiary"
                              to={sitzungstagPath(id)}
                              aria-label={`${label} bearbeiten`}
                            >
                              <KernIcon name="edit" />
                            </KernLinkButton>
                            <KernButton
                              type="submit"
                              name={INTENT}
                              value={`${DELETE}${id}`}
                              style="tertiary"
                              disabled={pending}
                              aria-label={`${label} löschen`}
                            >
                              <KernIcon name="delete" />
                            </KernButton>
                          </KernCluster>
                        </KernCell>
                      </KernRow>
                    );
                  })
                )}
              </KernTableBody>
            </KernTable>
          </Form>
          <Form method="post" className="kern-w-full">
            <KernStack gap="md" align="start">
              <KernHeading size="medium" level={2} id="rueckmeldedatum">
                Rückmeldedatum
              </KernHeading>
              {responseWorkingDaysSaved && !rejected && (
                <KernAlert type="success" title="Ihr Rückmeldedatum wurde gespeichert." />
              )}
              <KernBody className="kern-m-none">
                {/* Counts Arbeitstage although the label, as in Figma, says "Tagen". */}
                Wenn Sie eine Terminanfrage erstellen, schlagen wir als Rückmeldedatum den letzten
                dieser Tage vor, heute mitgezählt. Wochenenden und Feiertage am Gericht zählen nicht
                mit.
              </KernBody>
              <KernBody className="kern-m-none">
                Bei der Erstellung der Terminanfrage können Sie das Rückmeldedatum auch individuell
                anpassen.
              </KernBody>
              <KernFormInput
                id={RESPONSE_FIELD}
                name={RESPONSE_FIELD}
                label="Gewünschte Rückmeldung in Tagen"
                error={rejected?.problem}
                defaultValue={rejected?.value ?? String(responseWorkingDays)}
                // Remounts when a rejected submit brings back what was typed.
                key={rejected?.value ?? String(responseWorkingDays)}
                width={4}
                maxLength={3}
                inputMode="numeric"
                autoComplete="off"
              />
              <KernButton type="submit" name={INTENT} value={RESPONSE} disabled={pending}>
                Speichern
              </KernButton>
            </KernStack>
          </Form>
          <Form method="post" className="kern-w-full">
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
          <Form method="post" className="kern-w-full">
            <KernStack gap="md" align="start">
              <KernHeading size="medium" level={2} id="pilotfunktionen">
                Pilotfunktionen
              </KernHeading>
              {pilotSaved && (
                <KernAlert type="success" title="Ihre Pilotfunktionen wurden gespeichert." />
              )}
              <KernBody className="kern-m-none">
                Neue Funktionen, die wir erproben. Sie können sie jederzeit ein- und ausschalten.
              </KernBody>
              <fieldset className="kern-fieldset settings__checks">
                <legend className="kern-sr-only">Pilotfunktionen</legend>
                <KernStack gap="md" className="kern-fieldset__body">
                  {PILOT_FEATURES.map((feature) => (
                    <div key={feature}>
                      <KernFormCheck
                        id={`pilot-${feature}`}
                        type="checkbox"
                        name={PILOT_FIELD}
                        value={feature}
                        label={pilotFeatureTexts[feature].label}
                        defaultChecked={pilotFeatures.includes(feature)}
                        aria-describedby={`pilot-${feature}-hint`}
                      />
                      <p className="kern-hint" id={`pilot-${feature}-hint`}>
                        {pilotFeatureTexts[feature].hint}
                      </p>
                    </div>
                  ))}
                </KernStack>
              </fieldset>
              <KernButton type="submit" name={INTENT} value={PILOT} disabled={pending}>
                Speichern
              </KernButton>
            </KernStack>
          </Form>
        </KernStack>
      </SidebarPage>
    </AppShell>
  );
}
