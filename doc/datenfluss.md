# Datenfluss

This document is intentionally in German because it is also meant for readers outside the
engineering team.

Welche Daten der Verhandlungstermin-Finder von welcher Nutzergruppe erhebt, wohin sie gehen und
wann sie gelöscht werden.

## Nutzergruppen

- **Administrator:in:** gehört zum Betrieb der App, nicht zum Gericht. Meldet sich per Magic Link
  an und bestätigt für die Administration zusätzlich einen Code aus einer Authenticator-App
  (zweiter Faktor), verwaltet Nutzende und erlaubte Domains. Ist nur dann auch Richter:in, wenn sie diese Rolle
  zusätzlich hat; dann hat sie auch ein Gericht.
- **Richter:in:** meldet sich per Magic Link an, erstellt Terminanfragen, lädt Verfahrensbeteiligte
  ein und wählt den Termin.
- **Verfahrensbeteiligte (VB):** melden sich nicht an. Sie antworten über einen persönlichen
  Link oder über den Universal-Link der Terminanfrage (siehe
  [ADR 0004](adr/0004-participants-answer-through-tokens-not-accounts.md)).

In den Diagrammen sind Schritte weiß, gespeicherte Daten als Zylinder grau, Löschregeln gelb und
Daten, die die App per E-Mail, ERV oder als Download herausgibt, blau.
Angaben, die weggelassen werden können, sind mit „(optional)“ markiert.

## Überblick

```mermaid
flowchart TB
    classDef planned fill:#fff8d6,stroke:#b8a000,color:#000,stroke-dasharray:4 3

    subgraph Nutzergruppen
        ADM["Administrator:in"]
        RIC["Richter:in"]
        VB["Verfahrensbeteiligte<br>(ohne Anmeldung)"]
    end

    APP["Verhandlungstermin-Finder"]

    subgraph Speicher
        DB[("PostgreSQL")]
        LOKI[("Loki (Logs)")]
    end

    subgraph Extern["Externe Empfänger"]
        SMTP["Mailserver (SMTP, IMAP)"]
        ERV["Basisdienst ERV Versand<br>→ beA"]
        CAL["Kalender-Apps"]
        TRACK["Nutzungsanalyse (PostHog)<br>aus dem Browser: nur mit Zustimmung<br>vom Server: mit Zustimmung unter der ID<br>des Browsers, sonst anonym"]
        SENTRY["Fehlerüberwachung (Sentry)<br>geplant"]:::planned
    end

    ADM -- "Nutzende, Domains" --> APP
    RIC -- "Terminanfragen,<br>Verfahrensbeteiligte" --> APP
    VB -- "Antworten" --> APP

    APP --> DB
    APP --> LOKI
    APP -- "Magic Links, Einladungen,<br>Benachrichtigungen" --> SMTP
    SMTP -- "Unzustellbarkeitsmeldungen<br>(IMAP, täglicher Job)" --> APP
    APP <-- "Einladung als PDF,<br>Zustellstatus zurück<br>(über RabbitMQ)" --> ERV
    APP -- "Kalender-Feed" --> CAL
    Nutzergruppen -- "Seitenaufrufe, Klicks<br>(direkt aus dem Browser)" --> TRACK
    APP -- "Ereignisse der App<br>(mit Zustimmung: ID des Browsers,<br>sonst gemeinsame ID)" --> TRACK
    APP -.-> SENTRY
```

## Login (Administrator:in und Richter:in)

Administrator:innen und Richter:innen melden sich auf dieselbe Weise an.

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    N1(["Login auf der Startseite:<br>Administrator:in oder Richter:in<br>gibt die eigene E-Mail-Adresse<br>ins Login-Formular ein"])
    N1R{"Innerhalb der Rate Limits?<br>20 Anfragen je IP-Adresse in 10 Min.,<br>5 Links je E-Mail-Adresse in 15 Min."}
    N1RD[("Zähler (UNLOGGED-Tabellen):<br>• rateLimit: IP-Adresse (bei IPv6<br>das /64-Netz) mit Pfad, Anzahl,<br>Zeitpunkt der letzten Anfrage<br>• magic_link_throttle: HMAC der<br>E-Mail-Adresse (ohne Schlüssel nicht<br>zurückführbar), Anzahl, Beginn<br>des Zeitfensters")]:::data
    N1RDB["Nach Ablauf des Zeitfensters<br>bei späteren Anfragen gelöscht<br>Bei Absturz oder Failover<br>der Datenbank geleert"]:::deletion
    N1T["Keine Mail<br>(zu viele Anfragen je IP-Adresse:<br>Hinweis „zu viele Anfragen“)"]
    N2{"Konto vorhanden oder<br>erlaubte Domain mit Gericht?"}
    N3["Keine Mail, kein Konto<br>Die Seite antwortet wie bei<br>jeder anderen Adresse"]
    N4["📧 Magic Link wird<br>per E-Mail verschickt"]
    N4D[("Tabelle verification:<br>• Magic-Link-Token (gehasht)<br>• E-Mail-Adresse")]:::data
    N4S["An den Mailserver:<br>• E-Mail-Adresse<br>• Magic Link"]:::sent
    N4DB["Ungültig nach 5 Minuten,<br>nach einmaliger Nutzung gelöscht<br>Abgelaufene Einträge aller Personen<br>werden bei jedem Login gelöscht,<br>egal welcher Person,<br>höchstens alle 60 Sekunden"]:::deletion
    N5["Person klickt den Magic Link<br>in der E-Mail<br>(höchstens 20 Klicks je IP-Adresse<br>pro Minute, gezählt in rateLimit)"]
    N6{"Konto vorhanden?"}
    N7["Selbstregistrierung als Richter:in<br>(nur Domain mit Gericht)"]
    N7D[("• E-Mail-Adresse<br>• Name (Teil vor dem @)<br>• Rolle richter<br>• Gericht der Domain<br>• Kalender-Token")]:::data
    N7DB["Keine automatische Löschung<br>Gelöscht mit dem Konto"]:::deletion
    N8["Session wird angelegt"]
    N8C[("Cookie im Browser (jts.session_token):<br>• Session-Token mit Signatur")]:::data
    N8CB["Läuft nach 24 Stunden ab,<br>beim Abmelden gelöscht"]:::deletion
    N8D[("Datenbank (Tabelle session):<br>• Session-Token<br>• Nutzer-ID<br>• Ablaufzeitpunkt<br>• IP-Adresse<br>• User-Agent")]:::data
    N8DB["Beim Abmelden gelöscht<br>Läuft nach 24 Stunden ab<br>📋 TODO:<br>Automatische Löschung <br>der abgelaufenen Sessions<br>aus der Datenbank"]:::deletion

    N1 --> N1R
    N1R -.- N1RD -.- N1RDB
    N1R -- Nein --> N1T
    N1R -- Ja --> N2
    N2 -- Nein --> N3
    N2 -- Ja --> N4
    N4 -.- N4D -.- N4DB
    N4 -.- N4S
    N4 --> N5
    N5 --> N6
    N6 -- Ja --> N8
    N6 -- Nein --> N7
    N7 -.- N7D -.- N7DB
    N7 --> N8
    N8 -.- N8C -.- N8CB
    N8 -.- N8D -.- N8DB
```

## Administrator:in

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    A0(["Administrator:in ist angemeldet<br>(siehe Login)"])
    A1["Zweiter Faktor (ADR 19):<br>beim ersten Öffnen der Administration<br>einrichten (/admin/zwei-faktor/einrichten),<br>danach einmal je Session einen Code<br>eingeben (/admin/zwei-faktor)"]
    A1D[("Tabelle twoFactor:<br>• TOTP-Schlüssel (verschlüsselt)<br>• Backup-Codes (verschlüsselt,<br>werden nie angezeigt)<br>• Anzahl falscher Codes, gesperrt bis<br>Tabelle user: zweiter Faktor aktiv (ja/nein)<br>Tabelle session: Zeitpunkt des<br>bestätigten Codes")]:::data
    A1S["In die Authenticator-App der Person<br>(QR-Code, außerhalb der App):<br>• TOTP-Schlüssel<br>• E-Mail-Adresse als Kontoname<br>• Name des Dienstes"]:::sent
    A1DB["Gelöscht, wenn ein:e andere:r<br>Administrator:in oder der Betrieb (CLI)<br>ihn zurücksetzt, wenn die Rolle admin<br>entfällt, und mit dem Konto<br>Zeitpunkt in der Session: mit der Session"]:::deletion

    A6["Seiten Person hinzufügen<br>(/admin/users/neu/richter, /admin/users/neu/admin):<br>Administrator:in legt Richter:innen<br>oder Administrator:innen an"]
    A6D[("• Name (optional)<br>• E-Mail-Adresse<br>• Rollen (admin, richter oder beide)<br>• Gericht (genau dann, wenn die Person<br>Richter:in ist; bei Administrator:innen<br>optional)")]:::data
    A6DB["Gelöscht, wenn ein:e<br>Administrator:in das Konto löscht"]:::deletion
    A7["Seite Domain hinzufügen<br>(/admin/domains/neu):<br>Administrator:in gibt<br>eine Domain frei"]
    A7D[("• Domain<br>• Gericht der Domain")]:::data
    A7DB["Gelöscht, wenn ein:e<br>Administrator:in die Domain entfernt"]:::deletion
    A8["Seite Administration<br>(/admin):<br>Administrator:in löscht Personen<br>und Domains"]
    A8DB["Löscht auch Sessions, Magic Links,<br>Einstellungen und alle Terminanfragen<br>mit Verfahrensbeteiligten, Antworten<br>und Einladungen"]:::deletion
    A9["Seite Person bearbeiten<br>(/admin/users/:id):<br>Administrator:in ändert Name,<br>Rolle admin und Gericht"]
    A9D[("• Name (optional)<br>• Rollen<br>• Gericht<br>• Zweiter Faktor anderer<br>Administrator:innen: zurücksetzen")]:::data
    A9DB["Ohne Gericht ist die Person keine<br>Richter:in mehr: Gericht gelöscht,<br>Einstellungen und Terminanfragen<br>bleiben bis zur Löschung des Kontos"]:::deletion

    A0 --> A1
    A1 -.- A1D -.- A1DB
    A1 -.- A1S
    A1 --> A6
    A6 -.- A6D -.- A6DB
    A1 --> A7
    A7 -.- A7D -.- A7DB
    A1 --> A8
    A8 -.- A8DB
    A1 --> A9
    A9 -.- A9D -.- A9DB
```

## Richter:in

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    R0(["Richter:in ist angemeldet<br>(siehe Login)"])

    %% ===== Einstellungen =====
    R7["Seite Einstellungen (/einstellungen):<br>Richter:in legt Einstellungen an<br>(optional)"]
    R7D[("• Sitzungstage (optional):<br>Wochentag, Beginn, Ende<br>• Rückmeldedatum: Arbeitstage<br>bis zur Rückmeldung<br>• E-Mail-Benachrichtigungen (optional):<br>abgeschlossen, jede Antwort,<br>Rückmeldedatum erreicht<br>• Pilotfunktionen (optional)")]:::data

    R0 --> R7
    R7 -.- R7D
    R7DB["Richter:in kann Sitzungstage<br>selbst löschen"]:::deletion
    R7D -.- R7DB

    %% ===== Terminanfrage =====
    R8["Seite Erstellen der Terminanfrage<br>(/overview/new):<br>Richter:in legt eine<br>Terminanfrage an"]
    R8D[("• Aktenzeichen<br>• Mindestdauer (nur mit Pilotfunktion)<br>• Zeitfenster (Beginn, Ende)<br>• Rückmeldedatum<br>• Gericht (vom Konto übernommen)")]:::data
    R9["Richter:in erfasst<br>Verfahrensbeteiligte<br>(Optional; max. 20)"]
    R9D[("Mindestens eins von:<br>• E-Mail-Adresse (optional)<br>• SAFE-ID (optional)<br>• Name (optional)<br>+ Persönliches Link-Token")]:::data
    R9DB["Richter:in kann VB<br>im Entwurf entfernen"]:::deletion
    R10["Richter:in veröffentlicht<br>die Terminanfrage"]
    R10D[("+ Universal-Link-Token")]:::data
    R10M["📧 Richter:in bekommt eine<br>Bestätigung mit Kalenderdatei<br>per E-Mail"]
    R10MS["An den Mailserver:<br>• E-Mail-Adresse der Richter:in<br>• Aktenzeichen, Gericht, Zeitfenster<br>(auch in der Kalenderdatei)<br>• Link zur Terminanfrage"]:::sent

    R0 --> R8
    R8 -.- R8D
    R8 --> R9
    R9 -.- R9D
    R9D -.- R9DB
    R9 --> R10
    R10 -.- R10D
    R10 --> R10M
    R10M -.- R10MS

    %% ===== Einladen =====
    R11{"Wie wird eingeladen?"}
    R11A["📧 Einladung per E-Mail<br>mit persönlichem Link"]
    R11AS["An den Mailserver:<br>• E-Mail-Adresse der VB<br>• Aktenzeichen, Gericht,<br>Rückmeldedatum, Zeitfenster<br>• Persönlicher Link<br>Kein Name"]:::sent
    R11B["ERV-Nachricht mit PDF an die SAFE-ID<br>(RabbitMQ → Basisdienst<br>ERV Versand → beA)"]
    R11BD["An RabbitMQ → Basisdienst<br>ERV Versand → beA:<br>• SAFE-ID (Empfangsadresse)<br><br>In der XJustiz-Nachricht:<br>• Gericht als Absender<br>(Code aus GDS.Gerichte)<br>• Aktenzeichen<br>• Name, ohne Name die SAFE-ID<br><br>Im PDF:<br>• Name (wenn angegeben)<br>• Aktenzeichen, Gericht,<br>Rückmeldedatum, Zeitfenster<br>• Persönlicher Link"]:::sent
    R11C["Außerhalb der App:<br>Link kopiert oder ERV-PDF<br>heruntergeladen und selbst<br>verschickt (als manuell vermerkt)"]
    R11CS["Download des ERV-PDFs<br>(nur bei SAFE-ID):<br>• Name (wenn angegeben)<br>• Aktenzeichen, Gericht,<br>Rückmeldedatum, Zeitfenster<br>• Persönlicher Link<br>Dateiname: Aktenzeichen und Name"]:::sent
    R11D[("• Kanal (E-Mail, ERV, manuell)<br>• Status der Zustellung<br>• Korrelations-ID (ERV) bzw.<br>ID der Message-ID (E-Mail)<br>• Fehler der Zustellung (ERV;<br>bei E-Mail nur „bounced“)")]:::data

    R10 --> R11
    R11 -- E-Mail --> R11A
    R11A -.- R11AS
    R11 -- SAFE-ID --> R11B
    R11B -.- R11BD
    R11 -- manuell --> R11C
    R11C -.- R11CS
    R11 -.- R11D

    %% ===== Abschluss =====
    R12["Antworten der Verfahrensbeteiligten<br>kommen an (siehe unten)"]
    R13["Seite Auswahl des Termins<br>(/overview/…/select):<br>Richter:in wählt den Termin"]
    R13D[("• Gewähltes Zeitfenster<br>• Kalender-Sequenz")]:::data
    R14["📧 VB mit E-Mail-Einladung<br>bekommen den Termin per E-Mail"]
    R14S["An den Mailserver:<br>• E-Mail-Adresse der VB<br>• Aktenzeichen, Gericht,<br>gewählter Termin<br>(auch in der Kalenderdatei)<br>Kein Name"]:::sent
    R15["Kalender-Abo zeigt den Termin<br>(siehe Kalender-Abo unten)"]

    R11A & R11B & R11C --> R12
    R12 --> R13
    R13 -.- R13D
    R13 --> R14
    R14 -.- R14S
    R13 --> R15

    %% ===== Zusammenfassung =====
    R16(["Seite der Terminanfrage:<br>Richter:in lädt die Zusammenfassung<br>als PDF herunter, als Vermerk<br>für die Akte (optional, ab der<br>Veröffentlichung)"])
    R16S["Im PDF (zusammengestellt beim Download,<br>nicht gespeichert):<br>• Aktenzeichen, Gericht, Name der Richter:in,<br>Status, Termin, Rückmeldedatum,<br>Mindestdauer, Erstellungsdatum<br>• Zeitfenster mit der Antwort jeder VB<br>• Je VB: Name, E-Mail-Adresse, SAFE-ID<br>(soweit erfasst), Zeitpunkt der Antwort,<br>geteilte Abwesenheiten<br>• Je Einladung und Erinnerung:<br>Kanal, Zeitpunkt, Zustellstatus, Grund<br>einer gescheiterten Zustellung<br>Kein persönlicher Link, kein Universal-Link<br>Dateiname: Aktenzeichen und Zeitpunkt"]:::sent
    R16DB["Die heruntergeladene Datei liegt<br>außerhalb der App (z. B. in der<br>E-Akte) und wird nicht von uns gelöscht"]:::deletion

    R10 --> R16
    R16 -.- R16S
    R16S -.- R16DB

    %% ===== Löschung =====
    RDB["Keine automatische Löschung<br>Gelöscht mit dem Konto"]:::deletion
    RTODO["Gelöscht mit dem Konto<br>📋 TODO:<br>Automatische Löschung<br>30 Tage nach der<br>letzten Bearbeitung"]:::deletion
    R7D -.- RDB
    R8D -.- RTODO
    R9D -.- RTODO
    R10D -.- RTODO
    R11D -.- RTODO
    R13D -.- RTODO
```

## Kalender-Abo (Richter:in)

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    K1(["Seite Kalender abonnieren<br>(/kalender-abonnieren):<br>Richter:in kopiert die Abo-Adresse"])
    K1D[("• Kalender-Token (beim Anlegen<br>des Kontos erzeugt)<br>Abo-Adresse:<br>…/api/calendars/‹Token›/feed.ics")]:::data
    K1DB["Gelöscht mit dem Konto<br>Kann nicht erneuert werden"]:::deletion
    K2["Richter:in trägt die Abo-Adresse<br>in die Kalender-App ein"]
    K3{"Wer ruft den Feed ab?"}
    K3A["Die App auf dem Gerät<br>(z. B. klassisches Outlook)"]
    K3B["Die Server des Anbieters<br>(z. B. Exchange)"]
    K4["📅 Feed wird alle x Minuten abgerufen"]
    K4S["Im Feed:<br>• Aktenzeichen, Gericht<br>• Zeitfenster offener Terminanfragen,<br>abgesagte Zeitfenster markiert<br>• Mögliche Zeiträume<br>• Bestätigte Termine<br>• Link zur Terminanfrage<br>Keine Namen, keine E-Mail-Adressen,<br>keine SAFE-IDs"]:::sent
    K4DB["Kopien in der Kalender-App und<br>beim Anbieter liegen außerhalb<br>der App und werden nicht<br>von uns gelöscht"]:::deletion
    K5["Abo-Adresse im Browser geöffnet:<br>Weiterleitung auf eine Erklärseite,<br>kein Feed"]

    K6(["Seite der Terminanfrage:<br>Richter:in lädt eine Kalenderdatei<br>herunter (terminanfrage.ics, optional)"])
    K6S["In der Datei:<br>dieselben Daten wie im Feed,<br>nur für diese Terminanfrage"]:::sent

    K1 -.- K1D -.- K1DB
    K1 --> K2
    K2 --> K3
    K3 --> K3A
    K3 --> K3B
    K3A & K3B --> K4
    K4 -.- K4S
    K4S -.- K4DB
    K2 -- im Browser --> K5
    K6 -.- K6S
    K6S -.- K4DB
```

## Verfahrensbeteiligte

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    G1(["Verfahrensbeteiligte öffnen den Link<br>aus E-Mail, ERV-Nachricht oder von Richter:in<br>(/anfrage/…, keine Anmeldung, keine Session)"])
    G2{"Welcher Link?"}
    G3["Persönlicher Link:<br>Name ist Richter:in bekannt"]
    G4["Universal-Link:<br>VB gibt einen Namen an"]
    G4D[("• Name (Pflicht, max. 200 Zeichen)<br>Jede Antwort legt eine<br>neue Person an")]:::data
    G5["Seiten der Anfrage (/anfrage/…/zeitfenster):<br>VB beantwortet die Zeitfenster"]
    G5D[("• Verfügbar ja/nein je Zeitfenster<br>• Kleinere Zeitfenster (optional)")]:::data
    G6["Seite Nächste Schritte:<br>VB lädt eine Kalenderdatei<br>herunter (optional)"]
    G6S["In der Datei (terminblocker.ics):<br>• Zeitfenster, in denen die VB<br>verfügbar ist<br>• Aktenzeichen, Gericht<br>Kein Name, kein Link"]:::sent
    G7["📧 Richter:in wird per E-Mail informiert:<br>• Terminanfrage abgeschlossen (einmal;<br>abschaltbar, standardmäßig an)<br>• Jede Antwort (einschaltbar,<br>standardmäßig aus)"]
    G7S["An den Mailserver:<br>• E-Mail-Adresse der Richter:in<br>• Aktenzeichen, Gericht, Zeitfenster<br>• Namen der VB, die je Zeitfenster<br>verfügbar sind (nicht in der<br>Kalenderdatei)<br>• Bei jeder Antwort: Name<br>der antwortenden Person<br>• Link zur Terminanfrage"]:::sent
    GDB["Gelöscht mit dem Konto<br>der Richter:in<br>📋 TODO:<br>Automatische Löschung<br>30 Tage nach der<br>letzten Bearbeitung"]:::deletion

    G1 --> G2
    G2 -- persönlich --> G3
    G2 -- universal --> G4
    G4 -.- G4D
    G3 --> G5
    G4 --> G5
    G5 -.- G5D
    G5 --> G6
    G6 -.- G6S
    G5 --> G7
    G7 -.- G7S
    G4D -.- GDB
    G5D -.- GDB
```

## Täglicher Job (Rückmeldedatum)

Jeden Morgen um 06:00 Uhr (Berliner Zeit) läuft der tägliche Job (Kubernetes-CronJob `jts-daily`,
`scripts/daily.ts`). Er liest nur Daten, die schon in der Datenbank stehen, und erhebt keine neuen
personenbezogenen Daten. Er verschickt sie aber erneut: an den Mailserver und über RabbitMQ an den
Basisdienst ERV Versand.

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    J1(["Täglich 06:00 Uhr:<br>offene Terminanfragen mit Rückmeldedatum"])
    J2{"Rückmeldedatum?"}
    J3["Heute: VB, die noch nicht geantwortet haben<br>und vor heute eingeladen wurden,<br>werden erinnert – auf jedem Kanal,<br>auf dem ihre Einladung ankam"]
    J3A["📧 Erinnerung per E-Mail"]
    J3AS["An den Mailserver:<br>• E-Mail-Adresse der VB<br>• Aktenzeichen, Gericht, Rückmeldedatum<br>• Persönlicher Link<br>Kein Name"]:::sent
    J3B["ERV-Nachricht mit PDF<br>an die SAFE-ID"]
    J3BS["An RabbitMQ → Basisdienst<br>ERV Versand → beA:<br>• SAFE-ID (Empfangsadresse)<br><br>In der XJustiz-Nachricht:<br>• Gericht als Absender<br>(Code aus GDS.Gerichte)<br>• Aktenzeichen<br>• Name, ohne Name die SAFE-ID<br><br>Im PDF:<br>• Name (wenn angegeben)<br>• Aktenzeichen, Gericht, Rückmeldedatum<br>• Persönlicher Link"]:::sent
    J3D[("Je Erinnerung:<br>• Kanal (E-Mail, ERV)<br>• Status der Zustellung<br>• Korrelations-ID (ERV) bzw.<br>ID der Message-ID (E-Mail)<br>• Fehler der Zustellung<br>Je Terminanfrage:<br>• Zeitpunkt der Erinnerung")]:::data
    J4["Vorbei: Richter:in wird informiert<br>(abschaltbar, standardmäßig an;<br>nicht, wenn schon alle geantwortet haben)"]
    J4S["📧 An den Mailserver:<br>• E-Mail-Adresse der Richter:in<br>• Aktenzeichen, Gericht, Rückmeldedatum<br>• Link zur Auswahl des Termins<br>Keine Namen der VB"]:::sent
    J4D[("Je Terminanfrage:<br>• Zeitpunkt der Benachrichtigung")]:::data
    JDB["Gelöscht mit dem Konto<br>der Richter:in<br>📋 TODO:<br>Automatische Löschung<br>30 Tage nach der<br>letzten Bearbeitung"]:::deletion

    J1 --> J2
    J2 -- heute --> J3
    J3 --> J3A
    J3A -.- J3AS
    J3 --> J3B
    J3B -.- J3BS
    J3 -.- J3D
    J2 -- vor heute --> J4
    J4 -.- J4S
    J4 -.- J4D
    J3D -.- JDB
    J4D -.- JDB
```

Die Erinnerungen stehen in der Tabelle `participant_reminder`. Sie werden mit der Person
(Verfahrensbeteiligte) gelöscht, also auch mit der Terminanfrage und mit dem Konto der Richter:in.
Jede versendete E-Mail und jede übergebene ERV-Erinnerung steht mit IDs, Art und Status im
Audit-Log (siehe Logs), ohne Adresse und ohne SAFE-ID.

## Täglicher Job (unzustellbare E-Mails)

Ein Mailserver kann eine Einladung oder Erinnerung per E-Mail annehmen und erst später feststellen,
dass er sie nicht zustellen kann. Dann schickt er eine Unzustellbarkeitsmeldung (Bounce) an das
Postfach, von dem die App sendet. Jede Einladung und Erinnerung per E-Mail bekommt dafür eine eigene
Message-ID; ihre ID steht in `correlation_id`. Als erste Aufgabe liest der tägliche Job dieses
Postfach beim Mailanbieter (IONOS) über IMAP, mit denselben Zugangsdaten wie für SMTP.

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    B1(["Täglich 06:00 Uhr, vor den Erinnerungen:<br>Postfach der App über IMAP lesen"])
    B1S["Vom Mailserver gelesen,<br>nur im Arbeitsspeicher:<br>• Unzustellbarkeitsmeldungen mit<br>E-Mail-Adresse der VB, Message-ID<br>und Kopfzeilen der Einladung<br>bzw. Erinnerung"]:::sent
    B2{"Dauerhaft unzustellbar<br>(Status 5.x.x)?"}
    B3["Einladung bzw. Erinnerung mit<br>dieser Message-ID wird als<br>nicht zugestellt markiert"]
    B3D[("In participant_invitation bzw.<br>participant_reminder:<br>• Status failed<br>• Fehler „bounced“<br>Keine Adresse, kein Inhalt<br>der Meldung")]:::data
    B4["Meldung wird im Postfach gelöscht,<br>auch ohne passende Einladung<br>oder Erinnerung"]:::deletion
    B5["Vorübergehende Fehler und<br>alle anderen E-Mails bleiben<br>unverändert im Postfach"]

    B1 -.- B1S
    B1 --> B2
    B2 -- ja --> B3
    B3 -.- B3D
    B3 --> B4
    B2 -- nein --> B5
```

Die Seite der Person zeigt die Einladung danach als „nicht gesendet“. Die VB bekommt über diese
Einladung keine Erinnerung und keine weitere E-Mail. Der Fehler wird mit der Einladung bzw.
Erinnerung gelöscht (siehe oben). Das Audit-Log vermerkt jede markierte Meldung als
`email.bounced`, nur mit IDs.

Zur Fehlersuche: Passt eine Meldung zu keiner Einladung und keiner Erinnerung, protokolliert der Job
die Message-ID, die sie zitiert, oder, wenn sie keine zitiert, nur die Inhaltstypen ihrer Teile.
Jede versendete E-Mail protokolliert ihre Message-ID und die Antwort des Mailservers, darin
E-Mail-Adressen unkenntlich gemacht. Eine Message-ID enthält keine personenbezogenen Daten.

## Täglicher Job (nicht zugestellte Nachrichten)

Als letzte Aufgabe informiert der tägliche Job die Richter:in, wenn eine Einladung oder Erinnerung
eine VB nach dem Senden doch nicht erreicht hat: Die E-Mail kam als unzustellbar zurück (siehe
oben), der Basisdienst ERV Versand hat die Nachricht abgelehnt, oder er hat nicht rechtzeitig
geantwortet. Eine Einladung, die schon beim Senden scheitert, zeigt die Seite der Richter:in sofort
an; dafür gibt es keine E-Mail.

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    N1(["Täglich 06:00 Uhr, nach den Erinnerungen:<br>nicht zugestellte Einladungen und<br>Erinnerungen, über die die Richter:in<br>noch nicht informiert wurde"])
    N2{"Terminanfrage offen,<br>VB hat nicht geantwortet,<br>keine neuere Nachricht<br>auf demselben Kanal?"}
    N3["📧 Eine E-Mail je Terminanfrage<br>an die Richter:in"]
    N3S["An den Mailserver:<br>• E-Mail-Adresse der Richter:in<br>• Aktenzeichen, Gericht<br>• Je betroffener VB: Name, ohne Name<br>die E-Mail-Adresse bzw. SAFE-ID<br>• Einladung oder Erinnerung, Kanal<br>• Link zur Terminanfrage<br>Kein Fehlergrund"]:::sent
    N4["Keine E-Mail"]
    N5[("In participant_invitation bzw.<br>participant_reminder:<br>• Zeitpunkt, zu dem der Fehler<br>behandelt wurde")]:::data
    NDB["Gelöscht mit der Einladung<br>bzw. Erinnerung (siehe oben)"]:::deletion

    N1 --> N2
    N2 -- ja --> N3
    N3 -.- N3S
    N2 -- nein --> N4
    N3 -.- N5
    N4 -.- N5
    N5 -.- NDB
```

Über jeden Fehler wird die Richter:in höchstens einmal informiert. Geht die E-Mail nicht raus,
versucht der Job es am nächsten Tag erneut. Das Audit-Log vermerkt die E-Mail als `email.sent` mit
der Art `delivery-failed`, nur mit IDs. Die Logs nennen keine Namen, Adressen oder SAFE-IDs.

## Cookie-Einstellungen (alle Nutzergruppen)

Jede Person kann im Cookie-Banner oder auf der Seite „Cookie-Einstellungen“ zustimmen oder ablehnen,
dass ihre Nutzung analysiert wird, ob angemeldet oder nicht (siehe
[ADR 0015](adr/0015-measure-usage-with-posthog.md)). Das Banner erscheint auf den Seiten
der App, bis die Person geantwortet hat. Ausgenommen sind die Cookie-Einstellungen selbst, die
Fehlerseiten (z. B. 404) und die Kitchen Sink. Der Footer verlinkt die Cookie-Einstellungen immer.
Das gilt auch, wenn PostHog nicht konfiguriert ist: Dann wird nur die Antwort im Cookie gespeichert
und nichts an PostHog gesendet. Ist PostHog konfiguriert, sendet der Server jede Antwort als
Ereignis (siehe Ereignisse vom Server).

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000

    C1(["Person antwortet im Cookie-Banner<br>oder in den Cookie-Einstellungen"])
    C1C[("Cookie im Browser (jts.analytics-consent):<br>• Zustimmung zur Nutzungsanalyse (ja/nein)")]:::data
    C1CB["Läuft nach einem Jahr ab,<br>bei jeder neuen Wahl überschrieben"]:::deletion

    C1 -.- C1C -.- C1CB

    C2["Ablehnung oder Widerruf<br>löscht auch das PostHog-Cookie ph_jts<br>(siehe Nutzungsanalyse)"]:::deletion
    C1 -- "Nein" --> C2
```

Die Antwort liegt nur im Cookie. Sie enthält keine ID und nichts, das auf die Person schließen
lässt, und wird weder in der Datenbank noch im Log gespeichert. An PostHog geht eine
Ablehnung nur ohne Bezug zur Person. Das Cookie gilt nur für den Pfad der
App und ist für Skripte nicht lesbar.

## Nutzungsanalyse mit PostHog (alle Nutzergruppen)

PostHog bekommt Daten aus zwei Quellen: aus dem Browser und vom Server der App. Ist PostHog nicht
konfiguriert, sendet keine von beiden etwas.

### Daten aus dem Browser

Nur wenn PostHog konfiguriert ist **und** die Person zugestimmt hat, lädt der Browser das
PostHog-Skript und sendet Daten. Vorher und nach einer Ablehnung wird das Skript nicht geladen, nichts
gespeichert und nichts gesendet. Ohne JavaScript sendet der Browser nie Daten an PostHog.

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    P1(["Person hat zugestimmt<br>und nutzt die App mit JavaScript"])
    P1C[("Cookie im Browser (ph_jts):<br>• Zufällige ID des Browsers<br>• Sitzungs-ID mit Zeitpunkten<br>Keine Tokens, keine URLs")]:::data
    P1L[("Lokaler Speicher des Browsers:<br>• Dieselben IDs<br>• Erste URL der Sitzung und Seite davor,<br>ungekürzt, also ggf. mit Token<br>(verlässt den Browser nur gekürzt)<br>• Zustimmung (__ph_opt_in_out_jts)<br><br>Speicher des Browser-Tabs:<br>• ID des Tabs")]:::data
    P1B["Beim Widerruf gelöscht. Es bleiben nur<br>dessen Zeitpunkt und, bis der Tab<br>geschlossen wird, die ID des Tabs.<br>Läuft die Zustimmung nach einem Jahr ab:<br>beim nächsten Besuch gelöscht.<br>Ohne weiteren Besuch läuft das Cookie<br>spätestens nach einem Jahr ab,<br>der lokale Speicher nicht"]:::deletion
    P2["Seitenaufruf, Verlassen der Seite,<br>Klick, Änderung oder Absenden<br>eines Formulars"]
    P2S["An PostHog, direkt oder über einen Proxy<br>(Adresse in PUBLIC_POSTHOG_API_HOST):<br>• Ereignis und Zeitpunkt<br>• URL und Seite davor, ohne Tokens,<br>IDs und Query (/anfrage/:token)<br>• Art und Position des angeklickten<br>Elements<br>• Browser, Gerätetyp, User-Agent,<br>Sprache, Zeitzone, Bildschirmgröße<br>• IDs aus dem Cookie<br>• Kennzeichnung app: jts<br>• IP-Adresse (durch die Verbindung)"]:::sent
    P2N["Nie gesendet:<br>Texte der Seite, Eingaben, Attribute<br>der Elemente, Namen, E-Mail-Adressen,<br>Aktenzeichen, SAFE-IDs, Tokens.<br>Keine Aufzeichnung der Sitzung"]:::sent
    P2B["Aufbewahrung in PostHog hinterlegt<br>(siehe Betrieb)"]:::deletion

    P1 -.- P1C -.- P1B
    P1 -.- P1L -.- P1B
    P1 --> P2
    P2 -.- P2S -.- P2B
    P2 -.- P2N
```

- **Empfänger:** PostHog. Die Umgebungsvariable `PUBLIC_POSTHOG_API_HOST` legt fest, ob der Browser PostHog
  direkt oder über einen Proxy anspricht. Eigene Namen für Cookie und Zustimmung und die Kennzeichnung
  `app: jts` trennen die Daten von denen anderer Anwendungen.
- **Widerruf:** Mit JavaScript stoppt die Erfassung sofort, auch in anderen offenen Tabs, und Cookie
  und lokaler Speicher werden gelöscht. Wer später erneut zustimmt, bekommt eine neue ID. Ereignisse
  von vor dem Widerruf können noch einige Sekunden danach gesendet werden. Ohne JavaScript löscht der
  Server das Cookie. Den lokalen Speicher löscht dann der nächste Seitenaufruf mit JavaScript. Bereits
  gesendete Daten löscht der Widerruf nicht.
- **Kürzen der URLs:** `app/lib/analytics/route-rules.ts` legt für jede Seite fest, was PostHog von
  ihrer URL sehen darf. Tokens und IDs werden durch ihren Namen ersetzt. Zu Adressen, die es in der
  App nicht gibt, wird nichts gesendet. Ein Test schlägt fehl, wenn für eine Seite die Regel fehlt.
  Ein weiterer führt das echte PostHog-Skript aus und schlägt fehl, wenn ein Token oder ein Text der
  Seite gesendet würde.

### Ereignisse vom Server

Der Server sendet jedes Ereignis des Audit-Logs (siehe Logs) unter demselben Namen auch an PostHog,
außerdem jede Antwort auf die Frage nach der Zustimmung. Das geschieht auch ohne Zustimmung und ohne
JavaScript, dann aber ohne Bezug zur Person: Alle diese Ereignisse tragen dieselbe gemeinsame ID.

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    S1(["Ereignis im Audit-Log<br>(z. B. appointment.published), durch eine<br>Person oder den täglichen Job"])
    S2{"Zustimmung und<br>PostHog-Cookie ph_jts<br>vorhanden?"}
    S3["Zufällige ID des Browsers<br>aus dem Cookie"]
    S4["Gemeinsame ID aller Personen:<br>jts-‹Umgebung›, ohne Personenprofil"]
    S5(["Antwort im Cookie-Banner oder<br>in den Cookie-Einstellungen"])
    S6S["An PostHog, direkt oder über einen Proxy:<br>• Name des Ereignisses und Zeitpunkt<br>• ID (siehe oben)<br>• Muster der Seite (/anfrage/:token)<br>• Kennzeichnung app: jts<br>• Je nach Ereignis: Art des Magic Links<br>(Login oder Registrierung), Art des<br>Rate Limits, Fehlercode der Anmeldung,<br>benötigte Rolle, Einladungskanal, Art und<br>Status einer Nachricht, Selbstregistrierung<br>ja/nein, geänderte Benachrichtigung und<br>ob sie an ist, Arbeitstage bis zur<br>Rückmeldung<br>• Bei der Antwort: ja/nein und ob im<br>Banner oder in den Einstellungen<br>• IP-Adresse des Servers"]:::sent
    S6N["Nie gesendet:<br>Nutzer-, Terminanfrage- und<br>Teilnehmenden-IDs, Namen, E-Mail-Adressen,<br>SAFE-IDs, Aktenzeichen, Domains,<br>Gerichtscodes, Tokens, IP-Adresse und<br>User-Agent der Person"]:::sent
    S6B["Aufbewahrung in PostHog hinterlegt<br>(siehe Betrieb)"]:::deletion

    S1 --> S2
    S2 -- ja --> S3
    S2 -- nein --> S4
    S5 -- Ja --> S2
    S5 -- Nein --> S4
    S3 & S4 --> S6S
    S6S -.- S6B
    S6S -.- S6N
```

- **Mit Zustimmung** gehören die Ereignisse vom Server zu denen aus demselben Browser. In PostHog ist
  dann zum Beispiel sichtbar, dass sich jemand in einem Browser angemeldet, eine Terminanfrage
  veröffentlicht oder ein Konto angelegt hat, aber nicht, wer das war.
- **Antwort auf die Frage nach der Zustimmung:** Eine Ablehnung oder ein Widerruf wird immer unter
  der gemeinsamen ID gesendet, auch wenn das PostHog-Cookie noch da ist. Auch die erste Zustimmung
  trägt die gemeinsame ID, weil der Browser seine ID erst danach bekommt.
- **Täglicher Job:** Seine Ereignisse (`email.sent`, `email.bounced`, `erv.sent`) gehören zu keiner
  Seite und tragen immer die gemeinsame ID.
- **Auswahl der Angaben:** `app/lib/analytics/audit-events.server.ts` legt für jedes Ereignis fest,
  welche Angaben gesendet werden. Alles andere bleibt im Audit-Log. Ein Test führt das echte
  PostHog-Paket aus und schlägt fehl, wenn eine ID oder ein Token gesendet würde.

### Noch offen

Endgültiger Text des Cookie-Banners und Ergänzung der Datenschutzerklärung.

## Logs

Logs entstehen bei allen Nutzergruppen.

```mermaid
flowchart TB
    classDef data fill:#eeeeee,stroke:#777777,color:#000
    classDef deletion fill:#fff8d6,stroke:#b8a000,color:#000
    classDef sent fill:#e3eefc,stroke:#3a6ea5,color:#000

    L1["Jede Anfrage"]
    L1D[("Access-Log:<br>• Request-ID<br>• Methode<br>• Routen-Muster (ohne Token und Query)<br>• Status, Antwortzeit, Größe")]:::data
    L2["Jede Aktion von Administrator:in,<br>Richter:in, VB oder System<br>sowie jeder Anmeldeversuch"]
    L2D[("Audit-Log:<br>• Ereignis (z. B. appointment.confirmed)<br>• Actor-ID (Nutzer-ID, Teilnehmenden-ID,<br>system, cli oder anonymous)<br>• Betroffene IDs: Nutzer-ID,<br>Terminanfrage-ID, Teilnehmenden-ID<br>• Domain, Gerichtscode (neu und vorher)<br>• Einladungskanal, Grund der Absage<br>• Art und Status jeder versendeten<br>E-Mail (ohne Adresse, außer Magic Links)<br>und jeder übergebenen ERV-Erinnerung<br>• Unzustellbare E-Mails (nur IDs)<br>• Geänderte Einstellung mit<br>altem und neuem Wert<br>• Selbstregistrierung ja/nein,<br>Anzahl verschobener Entwürfe<br>• An- und Abmeldung (Nutzer-ID),<br>angeforderter Magic Link (Nutzer-ID<br>oder anonymous, Login oder Registrierung),<br>abgelehnter Magic Link, erreichtes<br>Rate Limit (anonymous, email oder ip) und<br>fehlgeschlagene Anmeldung (anonymous,<br>Fehlercode wie INVALID_TOKEN)<br>• Verweigerter Zugriff (Nutzer-ID,<br>benötigte Rolle)")]:::data
    L3["Jeder Fehler"]
    L3D[("Fehler-Log:<br>• Fehlertyp, Meldung, Code, Stacktrace<br>(E-Mail-Adressen ersetzt)<br>• IDs")]:::data
    L5["Jede vom Browser gemeldete<br>CSP-Verletzung"]
    L5D[("CSP-Log (höchstens 100 pro Minute):<br>• Direktive (z. B. script-src)<br>• Blockierte Quelle: Origin und Pfad<br>einer fremden Seite (ohne Query),<br>sonst self, inline oder eval<br>• Routen-Muster der Seite (ohne Token)<br>Nicht: URL der Seite, Referrer, Code-Ausschnitt")]:::data
    L4["stdout → Loki"]
    L4D[("Nie im Log:<br>E-Mail-Adressen, Namen, SAFE-IDs,<br>Tokens, Links, Cookies, IP-Adressen")]:::data
    LDB["Aufbewahrung in Loki: 30 Tage,<br>danach gelöscht"]:::deletion

    L1 -.- L1D --> L4
    L2 -.- L2D --> L4
    L3 -.- L3D --> L4
    L5 -.- L5D --> L4
    L4 -.- L4D
    L4 -.- LDB
```

Die App schreibt die Logs als JSON nach stdout und verschickt sie nicht selbst (siehe Abschnitt
„Logging“ im README). Die Plattform von DigitalService sammelt sie in Loki und bewahrt sie 30 Tage
auf (Production Readiness Checklist der Plattform, „Log retention“). Das gilt auch für das Audit-Log. Bekannte Felder wie `email`, `token` oder `safeId` schwärzt
`app/lib/infra/logging.ts` zusätzlich.

Browser melden Verletzungen der Content Security Policy an `/verhandlungstermin-finder/csp-report`
(siehe ADR 17). Die Meldung enthält die URL der Seite mit einem möglichen Token, den Referrer und
einen Ausschnitt des blockierten Codes. Die App liest daraus nur die oben genannten Felder,
protokolliert sie und verwirft die Meldung; gespeichert wird sie nicht.

## Backups der Datenbank

STACKIT sichert die Datenbank von Production und Staging jeden Tag um 03:00 UTC und zeichnet jede
Änderung laufend auf. Jede Sicherung wird 32 Tage aufbewahrt. So lässt sich die Datenbank auf jede
Minute der letzten 32 Tage zurücksetzen. Backups werden nur genutzt, um die Datenbank nach einem
Schaden wiederherzustellen (Runbook im Infra-Repository, „Restore from a backup“).

Was in der App gelöscht wird, bleibt deshalb bis zu 32 Tage in den Backups. Mit der geplanten
automatischen Löschung 30 Tage nach der letzten Bearbeitung (siehe die TODOs oben) sind die Daten
spätestens 62 Tage nach der letzten Bearbeitung auch aus den Backups verschwunden.

Eine Wiederherstellung setzt die Datenbank auf einen früheren Zeitpunkt zurück. Was danach gelöscht
wurde, ist dann wieder da. Das Runbook beschreibt, wie diese Löschungen anhand des Audit-Logs
wiederholt werden.

## Offene Themen

Dokumentation erfolgt, sobald diese Themen implementiert sind.

- **Nutzungsanalyse:** Die Umfrage „Problem melden“. Was der Browser und der Server an PostHog
  senden, steht oben, mit den noch offenen Punkten.
- **Fehlerüberwachung:** Sentry

## Betrieb (hier nicht behandelt)

Diese Themen hängen davon ab, wo und wie die App betrieben wird. Sie stehen nicht im Code und werden
deshalb hier nicht beschrieben.

- **Logs vor der App:** Ingress, Load Balancer oder Webserver vor der App könnten weitere Daten wie z. B. IP-Adressen oder
  vollständige URLs mit Tokens loggen.
- **Externe Dienste:** Mailserver, RabbitMQ und Basisdienst ERV Versand.
- **PostHog:** Aufbewahrungsdauer, Umgang mit IP-Adressen und Zugriffsrechte sind im PostHog-Projekt
  hinterlegt.
- **Kalenderanbieter**
