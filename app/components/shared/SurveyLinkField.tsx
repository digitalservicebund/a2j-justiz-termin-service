import { useEffect, useRef, useState } from "react";

import { useHydrated } from "~/lib/web/use-hydrated";

import { KernButton } from "./kern/KernButton";
import { KernIcon } from "./kern/KernIcon";
import { KernLabel } from "./kern/KernLabel";
import { KernStack } from "./kern/KernStack";

import "./SurveyLinkField.css";

type CopyState = "idle" | "copied" | "failed";

const ANNOUNCEMENT: Record<CopyState, string> = {
  idle: "",
  copied: "Link kopiert",
  failed: "Der Link konnte nicht kopiert werden. Kopieren Sie ihn aus dem Feld.",
};

// The link to the survey, for the judge to pass on. With JavaScript it is a link and a button that
// copies it. Without JavaScript, and when the browser does not let the page copy, the whole link
// sits in a read-only field to copy by hand.
export function SurveyLinkField({ id, url }: Readonly<{ id: string; url: string }>) {
  const hydrated = useHydrated();
  const [state, setState] = useState<CopyState>("idle");
  // How often the link was copied. Each copy changes the announcement a little, so screen readers
  // announce a repeated copy too: they ignore a live region whose text stays the same.
  const [copies, setCopies] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);

  // Copying failed: the field takes the focus with the link selected, ready to copy by hand.
  useEffect(() => {
    if (state !== "failed" || !field.current) return;
    field.current.focus();
    field.current.select();
  }, [state]);

  async function copy() {
    try {
      // Without the Clipboard API (an insecure origin, an old browser) this throws as well.
      await navigator.clipboard.writeText(url);
      setState("copied");
      setCopies((count) => count + 1);
    } catch {
      setState("failed");
    }
  }

  return (
    <KernStack gap="sm" align="start" className="survey-link-field">
      {hydrated && state !== "failed" ? (
        <>
          <a
            className="kern-link survey-link-field__link"
            href={url}
            target="_blank"
            rel="noreferrer"
          >
            <KernIcon name="open-in-new" size="small" />
            {url}
            <span className="kern-sr-only"> (öffnet in neuem Tab)</span>
          </a>
          <KernButton type="button" style="secondary" className="kern-btn--small" onClick={copy}>
            <KernIcon name={state === "copied" ? "check" : "content-copy"} size="small" />
            <KernLabel>Link zur Terminanfrage kopieren</KernLabel>
          </KernButton>
        </>
      ) : (
        <LinkField id={id} url={url} ref={field} />
      )}
      {/* Always in the page, so that screen readers notice when its text changes. */}
      <output className="kern-hint">
        {ANNOUNCEMENT[state]}
        {state === "copied" && copies % 2 === 0 && "\u00A0"}
      </output>
    </KernStack>
  );
}

// The link contains a full UUID and is long, so it wraps inside a read-only textarea instead of
// overflowing. A textarea can be focused, so copying by hand works by keyboard and without JavaScript.
function LinkField({
  id,
  url,
  ref,
}: Readonly<{ id: string; url: string; ref: React.Ref<HTMLTextAreaElement> }>) {
  const hintId = `${id}-hint`;
  return (
    <>
      <KernLabel htmlFor={id}>Link zur Terminanfrage</KernLabel>
      <textarea
        ref={ref}
        id={id}
        className="kern-form-input__input survey-link-field__input"
        readOnly
        rows={3}
        spellCheck={false}
        autoComplete="off"
        aria-describedby={hintId}
        value={url}
      />
      <p className="kern-hint" id={hintId}>
        Klicken Sie in das Feld, markieren Sie alles mit Strg+A und kopieren Sie den Link mit Strg+C
        (Mac: Cmd+A und Cmd+C).
      </p>
    </>
  );
}
