import { formatResponseDeadline } from "~/core/domain/time/format";
import { dayFromWire } from "~/core/domain/time/wire";

import { KernDescriptionListItem } from "./kern/KernDescriptionList";

export const RESPONSE_DEADLINE_LABEL = "Rückmeldung spätestens am";

// "Rückmeldung spätestens am: Montag, 30. November 2026, 23:59 Uhr" in the facts of a
// Terminanfrage. Terminanfragen from before the Rückmeldedatum have none, and show nothing.
export function ResponseDeadlineItem({ day }: Readonly<{ day: string | null }>) {
  if (!day) return null;
  return (
    <KernDescriptionListItem label={RESPONSE_DEADLINE_LABEL}>
      {formatResponseDeadline(dayFromWire(day))}
    </KernDescriptionListItem>
  );
}
