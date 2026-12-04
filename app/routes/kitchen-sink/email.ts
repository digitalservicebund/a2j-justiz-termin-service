import { findKitchenSinkEmail } from "./email-entries.server";
import { emailPreviewHtml } from "./email-entry";

type Params = { params: { entryId?: string; stateId?: string } };

// The HTML of an e-mail, rendered from its template with the state's fixture data, as a mail client
// shows it. A resource route: the mail brings its own document and styles.
export function loader({ params }: Params) {
  const state = findKitchenSinkEmail(params.entryId, params.stateId);
  if (!state) throw new Response("Not Found", { status: 404 });
  return new Response(emailPreviewHtml(state.render()), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
