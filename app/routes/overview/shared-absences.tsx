import {
  KernDescriptionList,
  KernDescriptionListItem,
} from "~/components/shared/kern/KernDescriptionList";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernStack } from "~/components/shared/kern/KernStack";

// Who shared Abwesenheiten after answering, and which, worded for display.
export type SharedAbsencesRow = { participantId: string; name: string; absences: string[] };

// The Abwesenheiten guests shared, so the judge can pick a Termin outside them. Only shown once
// somebody shared one.
export function SharedAbsences({ rows }: Readonly<{ rows: SharedAbsencesRow[] }>) {
  if (rows.length === 0) return null;
  return (
    <KernStack as="section" gap="sm" aria-labelledby="detail-abwesenheiten" className="kern-w-full">
      <KernHeading size="medium" level={2} id="detail-abwesenheiten">
        Abwesenheiten
      </KernHeading>
      <KernDescriptionList column>
        {rows.map(({ participantId, name, absences }) => (
          <KernDescriptionListItem key={participantId} label={name}>
            <ul className="shared-absences__list">
              {absences.map((absence) => (
                <li key={absence}>{absence}</li>
              ))}
            </ul>
          </KernDescriptionListItem>
        ))}
      </KernDescriptionList>
    </KernStack>
  );
}
