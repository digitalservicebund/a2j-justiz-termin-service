// Invoker commands: a button opens or closes the element that `commandfor` names, without
// JavaScript (https://html.spec.whatwg.org/multipage/form-elements.html#attr-button-command).
// React passes the lowercase attributes through, but its types do not know them yet.
declare module "react" {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- only an interface merges with React's
  interface ButtonHTMLAttributes<T> {
    command?: "show-modal" | "close" | "request-close" | `--${string}`;
    commandfor?: string;
  }
}

// Whether the browser runs a button's `command` on the element its `commandfor` names. Where it
// does not, the button's click handler does the same, so exactly one of them acts.
export function supportsInvokerCommands() {
  return (
    typeof HTMLButtonElement !== "undefined" && "commandForElement" in HTMLButtonElement.prototype
  );
}
