// Screens that Figma has designed for the current product but the app does not have yet. The other
// direction of the kitchen sink: it shows what is built, this lists what is designed and not built.
// Remove a screen from here in the pull request that builds it, and add the state to its entry.
// Sections that Figma marks as later, ideas, to be discussed or not relevant are left out.

import { figma } from "./fixtures";

export type NotBuiltScreen = {
  title: string;
  // What the screen is for, in a few words.
  description: string;
  figma: string;
};

export const notBuiltScreens: readonly NotBuiltScreen[] = [
  {
    title: "Neue Zeitfenster vorschlagen",
    description:
      "Nach „Kein Zeitfenster passt“ dieselbe Terminumfrage mit neuen Zeitfenstern und neuem Rückmeldedatum wiederholen",
    figma: figma("2635-161508"),
  },
  {
    title: "Neue Zeitfenster: Zusammenfassung",
    description: "Prüfseite mit „Terminanfrage aktualisieren“",
    figma: figma("2669-190018"),
  },
  {
    title: "Neue Zeitfenster: Nächste Schritte",
    description: "Seite nach dem Aktualisieren der Terminumfrage",
    figma: figma("2637-214056"),
  },
  {
    title: "Rückmeldedatum",
    description:
      "Feld beim Erstellen und Anzeige „Rückmeldung spätestens am“ auf allen Seiten der Terminumfrage",
    figma: figma("2486-249177"),
  },
  {
    title: "Übersicht: Rückmeldedatum erreicht",
    description: "Status „Rückmeldedatum erreicht“ in der Übersicht",
    figma: figma("2637-189191"),
  },
  {
    title: "Details: Rückmeldedatum erreicht",
    description:
      "Warnung „Das Rückmeldedatum wurde erreicht.“ mit „Zeitfenster überprüfen“; mit Akkordeon „Terminblocker im Kalender speichern“ (CalendarTeaser, Figma 2829-131280)",
    figma: figma("2508-148669"),
  },
  {
    title: "Übersicht: Alle haben geantwortet",
    description: "Status „Alle haben ihre Verfügbarkeiten angegeben“ in der Übersicht",
    figma: figma("2637-189192"),
  },
  {
    title: "Details: Alle haben geantwortet",
    description:
      "Hinweis, dass alle Verfahrensbeteiligten ihre Verfügbarkeiten geteilt haben; mit Akkordeon „Terminblocker im Kalender speichern“ (CalendarTeaser, Figma 2829-131281)",
    figma: figma("2637-204755"),
  },
  {
    title: "Verfügbarkeiten ansehen",
    description: "Übersicht der Verfügbarkeiten aller Verfahrensbeteiligten",
    figma: figma("2669-173461"),
  },
  {
    title: "Verfügbarkeiten ansehen: Filter",
    description: "Verfügbarkeiten nach Personen filtern",
    figma: figma("2687-254815"),
  },
  {
    title: "Verfügbarkeiten: Person",
    description: "Angaben einer Person im Detail",
    figma: figma("2685-127462"),
  },
  {
    title: "Verfügbarkeiten: Zeitfenster",
    description: "Ein Zeitfenster mit den Angaben aller Personen",
    figma: figma("2899-84149"),
  },
  {
    title: "Termin auswählen: ein Zeitfenster",
    description: "Nur ein Zeitfenster übrig, als Text statt Auswahl; nur die Startzeit eingeben",
    figma: figma("2669-176765"),
  },
  {
    title: "Umfrage: Abwesenheiten",
    description: "Optionaler Schritt, in dem Gäste Abwesenheiten angeben",
    figma: figma("2680-115692"),
  },
  {
    title: "Umfrage: Zusammenfassung mit Namen",
    description: "Zusammenfassung für einen persönlichen Link mit „Persönliche Daten“",
    figma: figma("2637-180460"),
  },
  {
    title: "Gast: Termin steht fest",
    description:
      "Seite für Gäste mit dem festgelegten Termin und „Termin im Kalender speichern“ (CalendarTeaser für Gäste mit Termin, Figma 2667-115484)",
    figma: figma("2330-76559"),
  },
  {
    title: "Gast: Termin vergangen",
    description: "Seite für Gäste nach dem Termin",
    figma: figma("2330-76558"),
  },
  {
    title: "Einrichtung: Gericht wählen",
    description: "Erster Schritt der Einrichtung nach der Anmeldung (in Figma unter „Redundant?“)",
    figma: figma("2649-188585"),
  },
  {
    title: "Einrichtung: Sitzungstage",
    description: "Verhandlungszeiten und Sitzungstage bei der Einrichtung, mit Zurück und Weiter",
    figma: figma("2668-123386"),
  },
  {
    title: "Einrichtung abgeschlossen",
    description: "Abschluss der Einrichtung mit „Zur Übersicht“",
    figma: figma("2649-195197"),
  },
  {
    title: "Administration: Person hinzufügen",
    description: "Eigene Seite für E-Mail-Adresse und Rolle einer neuen Person",
    figma: figma("2672-106835"),
  },
  {
    title: "Administration: Domain hinzufügen",
    description: "Eigene Seite für eine neue Domain",
    figma: figma("2672-106836"),
  },
  {
    title: "Startseite ohne Anmeldung (Teaser)",
    description: "Startseite ohne Anmeldeformular; in Figma „Design in progress“",
    figma: figma("2860-126345"),
  },
];
