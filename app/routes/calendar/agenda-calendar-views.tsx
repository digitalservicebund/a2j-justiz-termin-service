import { Component, lazy, Suspense, type ReactNode } from "react";

import { useHydrated } from "~/lib/web/use-hydrated";

import type { CalendarEvent } from "./agenda-calendar-events";

// FullCalendar needs the DOM, so it is only loaded in the browser, in a chunk of its own.
const AgendaCalendar = lazy(() => import("./agenda-calendar"));

type Props = Readonly<{
  events: CalendarEvent[];
  // The list of days the server renders. It is the page without JavaScript, while FullCalendar
  // loads, and if it fails to load.
  children: ReactNode;
}>;

// Shows the list of days in place of the calendar if loading or rendering FullCalendar fails.
class FallBackToList extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? this.props.children : <AgendaCalendar events={this.props.events} />;
  }
}

// The list, week and month views of the pilot feature "fullcalendar-views". The server and the
// first render in the browser show the list of days, so hydration matches and the page works
// without JavaScript. Once hydrated, FullCalendar takes its place.
export function AgendaCalendarViews({ events, children }: Props) {
  const hydrated = useHydrated();
  if (!hydrated) return children;
  return (
    <div className="agenda-calendar">
      <Suspense fallback={children}>
        <FallBackToList events={events}>{children}</FallBackToList>
      </Suspense>
    </div>
  );
}
