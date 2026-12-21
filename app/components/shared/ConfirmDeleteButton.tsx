import { useEffect, useId, useRef } from "react";
import { Form, useNavigation } from "react-router";

import { supportsInvokerCommands } from "~/lib/web/invoker-commands";

import { KernButton } from "./kern/KernButton";
import { KernIcon } from "./kern/KernIcon";

import "./ConfirmDeleteButton.css";

// A trash icon that asks before it deletes: a dialog with the consequences, "Abbrechen" and
// "Endgültig löschen", which posts the fields to the route's action. Adapted from DeleteButton in
// a2j-kommunikationsplattform (MIT, DigitalService GmbH des Bundes):
// https://github.com/digitalservicebund/a2j-kommunikationsplattform/blob/e9d36de071c5a1736e18127e90baceb30a50515d/app/ui/components/DeleteButton.tsx
// The changes: KERN markup and the danger colour instead of Tailwind, a small icon button that opens
// it, German texts passed in, no error message (the actions here treat something already deleted as
// done), and the dialog opens when the address names it (#id), so the kitchen sink can show it.
// A native modal <dialog>: the browser keeps the focus inside, Escape closes it and the focus goes
// back to the icon. The buttons open and close it with invoker commands (command, commandfor), so
// they work before the page hydrates; browsers without them get the same from the click handlers.
// "Abbrechen", the safe choice, is its first button, so it takes the focus when the dialog opens.
export function ConfirmDeleteButton({
  id,
  label,
  title,
  message,
  fields,
}: Readonly<{
  // Names the dialog in the address, which opens it, e.g. for the kitchen sink.
  id: string;
  // The accessible name of the icon, such as "person@example.com entfernen".
  label: string;
  title: string;
  message: string;
  // What the form posts to the action.
  fields: Record<string, string>;
}>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const navigation = useNavigation();
  const deleting =
    navigation.state !== "idle" &&
    Object.entries(fields).every(([name, value]) => navigation.formData?.get(name) === value);

  useEffect(() => {
    if (globalThis.location.hash === `#${id}`) dialogRef.current?.showModal();
  }, [id]);

  return (
    <>
      <KernButton
        type="button"
        style="secondary"
        className="kern-btn--x-small"
        aria-label={label}
        aria-haspopup="dialog"
        command="show-modal"
        commandfor={id}
        onClick={() => {
          if (!supportsInvokerCommands()) dialogRef.current?.showModal();
        }}
      >
        <KernIcon name="delete" />
      </KernButton>
      <dialog
        ref={dialogRef}
        id={id}
        className="kern-dialog confirm-delete__dialog"
        aria-labelledby={titleId}
      >
        <Form method="post" preventScrollReset replace>
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <header className="kern-dialog__header">
            <h2 id={titleId} className="kern-title">
              {title}
            </h2>
          </header>
          <section className="kern-dialog__body">
            <p className="kern-body">{message}</p>
          </section>
          <footer className="kern-dialog__footer">
            <KernButton
              type="button"
              style="secondary"
              command="close"
              commandfor={id}
              onClick={() => {
                if (!supportsInvokerCommands()) dialogRef.current?.close();
              }}
            >
              Abbrechen
            </KernButton>
            <KernButton type="submit" className="confirm-delete__confirm" disabled={deleting}>
              Endgültig löschen
            </KernButton>
          </footer>
        </Form>
      </dialog>
    </>
  );
}
