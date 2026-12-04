import { useMemo, useState } from "react";
import {
  Button,
  Collection,
  ComboBox,
  Header,
  I18nProvider,
  Input,
  type Key,
  Label,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  ListLayout,
  Popover,
  Text,
  Virtualizer,
} from "react-aria-components";

import type { CourtGroup } from "~/core/domain/court/court";

import { KernIcon } from "./kern/KernIcon";
import { classNames } from "./kern/layout";

import "./CourtComboBox.css";

export type CourtComboBoxProps = {
  id: string;
  name: string;
  label: string;
  groups: readonly CourtGroup[];
  defaultValue: string | null;
  error?: string;
  hint?: string;
};

// The courts whose name contains the query or whose code starts with it, still grouped by
// Bundesland. Groups without a match are left out.
export function filterCourtGroups(
  groups: readonly CourtGroup[],
  query: string,
): readonly CourtGroup[] {
  const needle = query.trim().toLocaleLowerCase("de");
  if (needle === "") return groups;
  return groups
    .map(({ label, courts }) => ({
      label,
      courts: courts.filter(
        ({ code, name }) =>
          name.toLocaleLowerCase("de").includes(needle) ||
          code.toLocaleLowerCase("de").startsWith(needle),
      ),
    }))
    .filter(({ courts }) => courts.length > 0);
}

// The searchable list of courts that CourtSelect shows once JavaScript runs. It submits the code
// of the picked court under the same name as the native dropdown, in a hidden input.
export function CourtComboBox({
  id,
  name,
  label,
  groups,
  defaultValue,
  error,
  hint,
}: Readonly<CourtComboBoxProps>) {
  const names = useMemo(
    () => new Map(groups.flatMap(({ courts }) => courts.map((court) => [court.code, court.name]))),
    [groups],
  );
  const [selectedKey, setSelectedKey] = useState<Key | null>(defaultValue);
  const selectedName = selectedKey === null ? "" : (names.get(String(selectedKey)) ?? "");
  const [inputValue, setInputValue] = useState(selectedName);
  // The whole list while the field shows the picked court, so opening it offers every court.
  // React Aria needs an id on every section and item.
  const items = useMemo(
    () =>
      filterCourtGroups(groups, inputValue === selectedName ? "" : inputValue).map(
        ({ label: groupLabel, courts }) => ({
          id: groupLabel,
          label: groupLabel,
          courts: courts.map((court) => ({ id: court.code, ...court })),
        }),
      ),
    [groups, inputValue, selectedName],
  );

  return (
    <I18nProvider locale="de-DE">
      <ComboBox
        id={id}
        name={name}
        formValue="key"
        className={classNames("kern-form-input court-combobox", error && "kern-form-input--error")}
        items={items}
        selectedKey={selectedKey}
        onSelectionChange={(key) => {
          setSelectedKey(key);
          setInputValue(key === null ? "" : (names.get(String(key)) ?? ""));
        }}
        inputValue={inputValue}
        onInputChange={setInputValue}
        isInvalid={Boolean(error)}
        menuTrigger="focus"
        // Stays open without a match, so the list can say that nothing matched.
        allowsEmptyCollection
      >
        <Label className="kern-label">{label}</Label>
        {hint && (
          <Text slot="description" elementType="p" className="kern-hint">
            {hint}
          </Text>
        )}
        <div className="court-combobox__field">
          <Input
            className={classNames(
              "kern-form-input__input court-combobox__input",
              error && "kern-form-input__input--error",
            )}
            placeholder="Gericht oder Code eingeben"
          />
          <Button className="court-combobox__button">
            <KernIcon name="chevron-right" />
          </Button>
        </div>
        {error && (
          <Text slot="errorMessage" elementType="p" className="kern-error">
            <span className="kern-icon kern-icon--danger" aria-hidden="true"></span>
            <span className="kern-body">{error}</span>
          </Text>
        )}
        <Popover className="court-combobox__popover" offset={0} maxHeight={320}>
          <Virtualizer
            layout={ListLayout} // Long court names wrap, so the rows are measured, not fixed.
            layoutOptions={{ estimatedRowSize: 40, estimatedHeadingSize: 36 }}
          >
            <ListBox
              className="court-combobox__list"
              renderEmptyState={() => (
                <p className="court-combobox__empty kern-body">Kein Gericht gefunden.</p>
              )}
            >
              {(group: (typeof items)[number]) => (
                <ListBoxSection id={group.label} className="court-combobox__section">
                  <Header className="court-combobox__header kern-body kern-body--small">
                    {group.label}
                  </Header>
                  <Collection items={group.courts}>
                    {(court) => (
                      <ListBoxItem
                        id={court.code}
                        textValue={court.name}
                        className="court-combobox__option kern-body"
                      >
                        {court.name}
                      </ListBoxItem>
                    )}
                  </Collection>
                </ListBoxSection>
              )}
            </ListBox>
          </Virtualizer>
        </Popover>
      </ComboBox>
    </I18nProvider>
  );
}
