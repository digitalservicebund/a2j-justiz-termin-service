import { useEffect, type RefObject } from "react";

// A field marked invalid, or a message that belongs to no field, such as the one under a table.
const PROBLEM = '[aria-invalid="true"], .kern-error';

// After a rejected submit, brings the first problem of the form into view, in the order of the page.
// A field also gets the focus, so it can be corrected at once. Runs again for every new set of
// errors, and not at all while there are none.
export function useScrollToFirstError(form: RefObject<HTMLFormElement | null>, errors: unknown) {
  useEffect(() => {
    if (!errors) return;
    const first = form.current?.querySelector<HTMLElement>(PROBLEM);
    if (!first) return;
    first.scrollIntoView({ block: "center" });
    if (first.matches("input, select, textarea")) first.focus({ preventScroll: true });
  }, [form, errors]);
}
