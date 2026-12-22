import { useEffect, useRef, type FormEvent, type RefObject } from "react";
import { useFetcher } from "react-router";

import { INTENT, intent } from "./intent";

// How long the page waits after the last keystroke before it saves.
export const AUTOSAVE_DELAY_MS = 1000;

const ID_FIELD = "appointmentId";

// What the form holds, without the id of the draft, to tell whether anything changed.
function snapshot(form: HTMLFormElement): string {
  const fields = new FormData(form);
  fields.delete(ID_FIELD);
  return new URLSearchParams([...fields].map(([key, value]) => [key, String(value)])).toString();
}

// Saves the draft while the judge types: a moment after the last keystroke, and at once when a
// field is left, so that following a link or closing the page loses nothing. Not when the field is
// left for a button of the form: that button saves, or as "Abbrechen" saves nothing. The page
// stays as it is. The first save of a new Terminanfrage starts the draft; its id then goes into the form and into the address, so a
// reload opens it. Without JavaScript the buttons still save.
//
// `savedId` is the draft the page knows of. Returns the draft to save into, and the handler for the
// form's submit: a button pressed while the first save is still on its way waits for it, so the two
// cannot start two drafts.
export function useAutosave(form: RefObject<HTMLFormElement | null>, savedId: string | null) {
  const fetcher = useFetcher<{ draftId: string | null }>();
  const draftId = fetcher.data?.draftId ?? savedId;
  const starting = fetcher.state !== "idle" && !draftId;

  // The latest values, for the listeners that are added once. Updated after every render.
  const latest = useRef({ fetcher, draftId, starting });
  useEffect(() => {
    latest.current = { fetcher, draftId, starting };
  });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastSaved = useRef<string | undefined>(undefined);
  const waiting = useRef<HTMLElement | null | undefined>(undefined);

  // What the page shows when it opens is saved already; so is what a submit sends (onSubmit).
  useEffect(() => {
    if (form.current) lastSaved.current = snapshot(form.current);
  }, [form]);

  useEffect(() => {
    const element = form.current;
    if (!element) return;

    // The fields to save, or nothing when they are saved already.
    const changes = () => {
      const current = snapshot(element);
      if (current === lastSaved.current) return undefined;
      lastSaved.current = current;
      const fields = new FormData(element);
      fields.set(INTENT, intent({ command: "autosave" }));
      if (latest.current.draftId) fields.set(ID_FIELD, latest.current.draftId);
      return fields;
    };
    function save() {
      clearTimeout(timer.current);
      timer.current = undefined;
      // Only one draft may start: the next save waits for the first.
      if (latest.current.starting) {
        timer.current = setTimeout(save, AUTOSAVE_DELAY_MS);
        return;
      }
      const fields = changes();
      if (fields) void latest.current.fetcher.submit(fields, { method: "post" });
    }

    const isButton = (target: EventTarget | null) =>
      target instanceof Element && target.closest("button") !== null;
    // A button pressed with the mouse may not take the focus (Safari), so the press says it.
    let pressing = false;
    const later = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(save, AUTOSAVE_DELAY_MS);
    };
    const press = (event: PointerEvent) => {
      if (!isButton(event.target)) return;
      pressing = true;
      clearTimeout(timer.current);
      timer.current = undefined;
      window.addEventListener("pointerup", () => setTimeout(() => (pressing = false)), {
        once: true,
      });
    };
    const leave = (event: FocusEvent) => {
      if (pressing || isButton(event.relatedTarget)) return;
      save();
    };
    // Closing or reloading the page: a request that outlives it.
    const close = () => {
      if (latest.current.starting) return;
      const fields = changes();
      if (fields) navigator.sendBeacon(element.action, fields);
    };
    element.addEventListener("input", later);
    element.addEventListener("pointerdown", press);
    element.addEventListener("focusout", leave);
    window.addEventListener("pagehide", close);
    return () => {
      element.removeEventListener("input", later);
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("focusout", leave);
      window.removeEventListener("pagehide", close);
      // Leaving the page for another one of the app saves what is still waiting.
      if (timer.current !== undefined) save();
    };
  }, [form]);

  // A reload opens the draft the first save started. The address changes without a navigation, so
  // the page keeps what was typed and any message it shows.
  useEffect(() => {
    if (!draftId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("entwurf") === draftId) return;
    url.searchParams.set("entwurf", draftId);
    window.history.replaceState(window.history.state, "", url);
  }, [draftId]);

  // The button that waited for the first save goes on now that the form knows the draft.
  useEffect(() => {
    if (!draftId || waiting.current === undefined) return;
    const submitter = waiting.current;
    waiting.current = undefined;
    form.current?.requestSubmit(submitter ?? undefined);
  }, [form, draftId]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (starting) {
      event.preventDefault();
      waiting.current = (event.nativeEvent as SubmitEvent).submitter;
      return;
    }
    // The submit saves what the form holds.
    lastSaved.current = snapshot(event.currentTarget);
  };

  return { draftId, onSubmit };
}
