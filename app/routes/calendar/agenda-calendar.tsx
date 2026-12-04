import {
  createPlugin,
  type DayCellMountArg,
  type EventContentArg,
  type EventInput,
  type FormatterInput,
} from "@fullcalendar/core";
import { NamedTimeZoneImpl } from "@fullcalendar/core/internal";
import deLocale from "@fullcalendar/core/locales/de";
import dayGridPlugin from "@fullcalendar/daygrid";
import listPlugin from "@fullcalendar/list";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { useMemo } from "react";
import { Link } from "react-router";

import { berlinOffsetMinutes, berlinWallClockArray, TIME_ZONE } from "~/core/domain/time/time-zone";

import type { CalendarEvent } from "./agenda-calendar-events";

import "./agenda-calendar.css";

// FullCalendar treats a named time zone as UTC unless a plugin tells it the offsets. This one asks
// the time module, so no other library is needed.
class BerlinTimeZone extends NamedTimeZoneImpl {
  offsetForArray(wallClock: number[]): number {
    return berlinOffsetMinutes(wallClock);
  }

  timestampToArray(instant: number): number[] {
    return berlinWallClockArray(instant);
  }
}

const berlinTimeZone = createPlugin({
  name: "berlin-time-zone",
  namedTimeZonedImpl: BerlinTimeZone,
});

const LIST_VIEW = "listMonth";
const WEEK_VIEW = "timeGridWeek";
const MONTH_VIEW = "dayGridMonth";

// "Listenansicht", the description of each view button. FullCalendar's German locale would make
// "Listesansicht" of the list.
const viewHints: Record<string, string> = {
  Liste: "Listenansicht",
  Woche: "Wochenansicht",
  Monat: "Monatsansicht",
};

const time: FormatterInput = { hour: "2-digit", minute: "2-digit", hour12: false };

type EventProps = Pick<CalendarEvent, "path" | "status" | "statusText" | "details">;

const toEventInput = ({ id, title, start, end, ...props }: CalendarEvent): EventInput => ({
  id,
  title,
  start,
  end,
  classNames: [`agenda-calendar__event--${props.status}`],
  extendedProps: props satisfies EventProps,
});

// The Terminumfrage as a link to its page, its status in words, so that colour is not the only
// sign, and in the list who is available.
function EventContent({ event, timeText, view }: EventContentArg) {
  const { path, statusText, details } = event.extendedProps as EventProps;
  const isList = view.type === LIST_VIEW;
  return (
    <span className="agenda-calendar__content">
      {!isList && timeText && <span className="agenda-calendar__time">{timeText}</span>}
      <Link to={path} className="agenda-calendar__link">
        {event.title}
      </Link>
      <span className="agenda-calendar__status">{statusText}</span>
      {isList && details && <span className="agenda-calendar__details">{details}</span>}
    </span>
  );
}

const renderEventContent = (arg: EventContentArg) => <EventContent {...arg} />;

// FullCalendar names a day of the month by its date only, so its events are left out of the name
// (WCAG 2.5.3). Without the label the cell is named by all it contains, the date included.
const nameDayCellByContent = ({ el }: DayCellMountArg) => el.removeAttribute("aria-labelledby");

// The judge's events in a list, a week or a month (pilot feature "fullcalendar-views"). Rendered in
// the browser only, see AgendaCalendarViews.
export default function AgendaCalendar({ events }: Readonly<{ events: CalendarEvent[] }>) {
  const eventInputs = useMemo(() => events.map(toEventInput), [events]);
  return (
    <FullCalendar
      plugins={[berlinTimeZone, listPlugin, timeGridPlugin, dayGridPlugin]}
      locale={deLocale}
      timeZone={TIME_ZONE}
      firstDay={1}
      initialView={LIST_VIEW}
      headerToolbar={{
        start: "prev,next today",
        center: "title",
        end: `${LIST_VIEW},${WEEK_VIEW},${MONTH_VIEW}`,
      }}
      // Words instead of arrow icons, which have no accessible name of their own.
      buttonIcons={false}
      buttonText={{ prev: "Zurück", next: "Weiter", today: "Heute" }}
      viewHint={(buttonText: string) => viewHints[buttonText] ?? buttonText}
      views={{
        [LIST_VIEW]: {
          buttonText: "Liste",
          listDayFormat: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
          listDaySideFormat: false,
        },
        [WEEK_VIEW]: {
          buttonText: "Woche",
          // "05.01.2099 – 11.01.2099". With the month in words FullCalendar drops the dot after the first day.
          titleFormat: { day: "2-digit", month: "2-digit", year: "numeric" },
          dayHeaderFormat: {
            weekday: "short",
            day: "numeric",
            month: "numeric",
            omitCommas: false,
          },
        },
        [MONTH_VIEW]: { buttonText: "Monat" },
      }}
      // As tall as the content: the week shows the whole day, so that nothing around midnight is
      // hidden in a scroll area of its own.
      contentHeight="auto"
      allDaySlot={false}
      nowIndicator
      events={eventInputs}
      eventContent={renderEventContent}
      dayCellDidMount={nameDayCellByContent}
      eventTimeFormat={time}
      slotLabelFormat={time}
      displayEventEnd
      dayMaxEvents
      noEventsText="In diesem Zeitraum stehen keine Termine und keine vorläufigen Zeitfenster an."
    />
  );
}
