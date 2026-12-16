import { lazy, Suspense } from "react";

import type { CourtGroup } from "~/core/domain/court/court";
import { useHydrated } from "~/lib/web/use-hydrated";

import { KernFormSelect } from "./kern/KernFormSelect";

// The browser only loads React Select once the page runs JavaScript, and keeps showing the native
// dropdown until it is there.
const CourtAutoSuggest = lazy(async () => ({
  default: (await import("./CourtAutoSuggest")).CourtAutoSuggest,
}));

// The field where an administrator picks a court, grouped by Bundesland. The loader passes the
// groups, so the code list stays on the server. On the server and before hydration it is a native
// dropdown, which stands in until JavaScript runs; then it becomes a field that suggests courts by
// name or code. Both submit the code under the same name.
export function CourtSelect({
  id,
  name,
  label,
  groups,
  defaultValue,
  emptyLabel,
  error,
  hint,
}: Readonly<{
  id: string;
  name: string;
  label: string;
  groups: readonly CourtGroup[];
  // The code of the court that is selected at first. Null selects the empty option.
  defaultValue: string | null;
  // The text of the option that stands for no court, in the native dropdown. Without it there is no
  // such option, so a court that is already set can be changed but not cleared. The field with
  // suggestions can always be cleared with its button.
  emptyLabel?: string;
  error?: string;
  hint?: string;
}>) {
  const hydrated = useHydrated();
  const nativeSelect = (
    <KernFormSelect
      id={id}
      name={name}
      label={label}
      error={error}
      hint={hint}
      defaultValue={defaultValue ?? ""}
      // Remounts when a rejected submit brings back what was picked.
      key={defaultValue ?? ""}
    >
      {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
      {groups.map(({ label: groupLabel, courts }) => (
        <optgroup key={groupLabel} label={groupLabel}>
          {courts.map(({ code, name: courtName }) => (
            <option key={code} value={code}>
              {courtName}
            </option>
          ))}
        </optgroup>
      ))}
    </KernFormSelect>
  );
  if (!hydrated) return nativeSelect;
  return (
    <Suspense fallback={nativeSelect}>
      <CourtAutoSuggest
        id={id}
        name={name}
        label={label}
        groups={groups}
        defaultValue={defaultValue}
        error={error}
        hint={hint}
        // Starts over when a rejected submit brings back what was picked.
        key={defaultValue ?? ""}
      />
    </Suspense>
  );
}
