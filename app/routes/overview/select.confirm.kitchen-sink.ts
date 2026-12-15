import { windowKey } from "~/core/domain/availability";
import { formatInstant } from "~/core/domain/time/format";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge, responseDeadline } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./select.confirm";
import OverviewSelectConfirm from "./select.confirm";

const window = {
  slotId: "s1",
  start: Temporal.Instant.from("2099-11-09T09:00:00Z"),
  end: Temporal.Instant.from("2099-11-09T13:00:00Z"),
};
const start = Temporal.Instant.from("2099-11-09T10:30:00Z");

export const overviewSelectConfirmEntry = kitchenSinkEntry<typeof route>({
  id: "termin-bestaetigen",
  title: "Termin bestätigen",
  path: "/overview/:appointmentId/select/confirm",
  figma: figma("2305-188360"),
  Component: OverviewSelectConfirm,
  states: {
    zusammenfassung: {
      title: "Zusammenfassung",
      status: {
        kind: "differs",
        reason:
          "Ohne Buttons „Alle einblenden“/„Alle ausblenden“; ohne Abschnitt „Verfahrensbeteiligte“; Verhandlungsdaten zusätzlich mit „Gericht“; „Rückmeldung spätestens am“ mit „, 23:59 Uhr“ (Ende des Tages ausdrücklich); Breadcrumb „Übersicht › Terminanfrage › Zeitfenster überprüfen“",
      },
      loaderData: {
        user: judge,
        id: "kitchen-sink-appointment",
        values: { slot: windowKey(window), hour: "11", minute: "30" },
        hidden: `fenster=${windowKey(window)}&stunde=11&minute=30`,
        overviewSearch: "",
        aktenzeichen: "574 C 2/99",
        court: "Court X",
        responseDeadline,
        termin: formatInstant(start),
      },
    },
  },
});
