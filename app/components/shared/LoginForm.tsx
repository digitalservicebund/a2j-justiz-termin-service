import { useEffect, useRef, type ReactNode } from "react";
import { Form, useNavigation } from "react-router";

import { ErrorMessage } from "./ErrorMessage";
import { KernButton } from "./kern/KernButton";
import { KernFormInput } from "./kern/KernFormInput";
import { KernIcon } from "./kern/KernIcon";
import { KernLabel } from "./kern/KernLabel";
import { clusterClassName } from "./kern/layout";

import "./LoginForm.css";
import { classNames } from "./kern/layout";

type LoginFormProps = {
  // Address to show again after a submission.
  email?: string;
  // Why the submitted address was rejected.
  error?: ReactNode;
  // The address was accepted. Whether a link went out is not told, so that nobody can find out
  // this way which addresses may sign in.
  sent?: boolean;
  // Shown with the answer to an accepted address, such as who may sign in.
  sentNote?: ReactNode;
  // Text of the submit button. Defaults to "Anmelden".
  submitLabel?: string;
};

const formLayout = clusterClassName({ gap: "xxs", align: "end" });
const sentLayout = clusterClassName({ wrap: false, gap: "sm", align: "start" });

export function LoginForm({
  email,
  error,
  sent = false,
  sentNote,
  submitLabel = "Anmelden",
}: Readonly<LoginFormProps>) {
  const navigation = useNavigation();
  const pending = navigation.state !== "idle";
  const sentRef = useRef<HTMLOutputElement>(null);

  useEffect(() => {
    if (sent && !pending) sentRef.current?.focus();
  }, [sent, pending]);

  return (
    // The name makes the form a landmark, so screen readers announce the field and the button as
    // one group and users can jump to it.
    <Form
      method="post"
      action="/?index"
      aria-label="Beim Verhandlungstermin-Finder anmelden"
      noValidate
      className={classNames("login-form", Boolean(error) && "login-form--error", formLayout)}
    >
      <KernFormInput
        id="login-email"
        label="E‑Mail-Adresse"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={email}
        invalid={Boolean(error)}
        aria-describedby={error ? "login-email-error" : undefined}
        required
      />
      <KernButton type="submit" disabled={pending}>
        <KernLabel>{pending ? "Wird gesendet…" : submitLabel}</KernLabel>
        <KernIcon name="arrow-forward" />
      </KernButton>
      {error && (
        <div className="login-form__message kern-basis-full kern-mt-sm">
          <ErrorMessage id="login-email-error">{error}</ErrorMessage>
        </div>
      )}
      {sent && (
        <output
          ref={sentRef}
          className={classNames("login-form__sent kern-basis-full kern-mt-md", sentLayout)}
          tabIndex={-1}
        >
          <KernIcon name="success" />
          <div className="kern-body">
            <p className="kern-m-none">
              Wenn Ihre E‑Mail-Adresse freigeschaltet ist, erhalten Sie in Kürze einen Anmelde-Link.
              Er ist 5 Minuten gültig und kann nur einmal verwendet werden. Sie haben keine E‑Mail
              erhalten?{" "}
              <button type="submit" className="kern-link login-form__resend" disabled={pending}>
                Anmelde-Link erneut senden
              </button>
            </p>
            {sentNote && <p className="kern-m-none kern-mt-xs">{sentNote}</p>}
          </div>
        </output>
      )}
    </Form>
  );
}
