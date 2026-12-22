import { useEffect, useRef, type FocusEvent, type ReactNode } from "react";
import { Form, type FetcherWithComponents } from "react-router";

import { KernButton } from "~/components/shared/kern/KernButton";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { useHydrated } from "~/lib/web/use-hydrated";

import { INTENT } from "./hearing-schedule";

// Marks a save the page made by itself: the action answers it instead of reloading the page.
export const AUTOSAVE = "autosave";

// How long typing pauses before a change is saved.
const PAUSE_MS = 500;

const always = () => true;

type AutoSaveFormProps = {
  // The fetcher of the section, so the page reads its answer, e.g. a problem with the input.
  fetcher: FetcherWithComponents<unknown>;
  // What the action saves, as the Speichern button would name it.
  intent: string;
  // Without JavaScript: the page came back after Speichern saved this section.
  savedAfterReload: boolean;
  // The section shows a problem, so it is not saved.
  problem: boolean;
  // Whether what is entered so far is worth saving while the judge is still in the section, e.g.
  // not a time typed halfway. Leaving the section saves it anyway, and shows what is wrong.
  ready?: (form: HTMLFormElement) => boolean;
  pending: boolean;
  children: ReactNode;
};

const serialize = (form: HTMLFormElement) =>
  JSON.stringify([...new FormData(form).entries()].map(([name, value]) => [name, String(value)]));

// A section of the settings that saves itself while the judge changes it: after a pause in typing,
// when focus leaves it, or after a click such as a checkbox or a plus button, and says nothing about
// it. Without JavaScript the section has its Speichern button instead, and "Gespeichert" next to it
// once the page came back from saving.
export function AutoSaveForm({
  fetcher,
  intent,
  savedAfterReload,
  problem,
  ready = always,
  pending,
  children,
}: Readonly<AutoSaveFormProps>) {
  const hydrated = useHydrated();
  const formRef = useRef<HTMLFormElement>(null);
  // What was saved last, so an unchanged section is not saved again.
  const lastSaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (formRef.current) lastSaved.current = serialize(formRef.current);
    return () => clearTimeout(timer.current);
  }, []);

  const save = (leaving: boolean) => {
    clearTimeout(timer.current);
    const form = formRef.current;
    if (!form) return;
    const current = serialize(form);
    if (current === lastSaved.current) return;
    if (!leaving && !ready(form)) return;
    lastSaved.current = current;
    const body = new FormData(form);
    body.set(AUTOSAVE, "1");
    void fetcher.submit(body, { method: "post" });
  };

  // Reads the section once React showed the change, e.g. the new number of a plus button.
  const later = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(false), PAUSE_MS);
  };

  const left = (event: FocusEvent<HTMLFormElement>) => {
    const next = event.relatedTarget;
    if (!(next instanceof Node && event.currentTarget.contains(next))) save(true);
  };

  return (
    <Form
      method="post"
      className="kern-w-full auto-save"
      noValidate
      ref={formRef}
      onInput={later}
      onChange={later}
      onClick={later}
      onBlur={left}
      onSubmit={(event) => {
        // Enter in a field saves at once, without leaving the page.
        if (!hydrated) return;
        event.preventDefault();
        save(true);
      }}
    >
      <input type="hidden" name={INTENT} value={intent} />
      {children}
      {/* Only without JavaScript: the section saves itself otherwise, without a word. */}
      {!hydrated && (
        <KernCluster gap="md" align="center" className="auto-save__footer">
          <KernButton type="submit" disabled={pending}>
            Speichern
          </KernButton>
          {savedAfterReload && !problem && (
            <p className="kern-body auto-save__status">
              <KernIcon name="success" />
              Gespeichert
            </p>
          )}
        </KernCluster>
      )}
    </Form>
  );
}

// Times are worth saving once each is complete, or all are empty.
export function timesReady(form: HTMLFormElement) {
  const inputs = [...form.querySelectorAll<HTMLInputElement>("input:not([type=hidden])")];
  if (inputs.some((input) => input.validity.badInput)) return false;
  const filled = inputs.filter((input) => input.value !== "").length;
  return filled === 0 || filled === inputs.length;
}

// A number is worth saving once something is typed.
export const numberReady = (form: HTMLFormElement) =>
  [...form.querySelectorAll<HTMLInputElement>("input:not([type=hidden])")].every(
    (input) => input.value !== "",
  );
