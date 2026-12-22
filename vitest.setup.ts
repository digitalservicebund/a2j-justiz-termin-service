// Global Vitest setup file (kept intentionally minimal).
import "@testing-library/jest-dom/vitest";

// jsdom has <dialog> but neither showModal() nor close(); these do what the tests rely on: the
// open attribute, and the close event.
function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
}

function close(this: HTMLDialogElement) {
  if (!this.hasAttribute("open")) return;
  this.removeAttribute("open");
  this.dispatchEvent(new Event("close"));
}

// jsdom has no layout, so it does not scroll either; tests that care spy on this.
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.close = close;
}
