import { findKitchenSinkPdf } from "./pdf-entries.server";

type Params = { params: { entryId?: string; stateId?: string } };

// A PDF, rendered with the state's fixture data. A resource route: the browser shows the PDF
// itself instead of downloading it.
export async function loader({ params }: Params) {
  const state = findKitchenSinkPdf(params.entryId, params.stateId);
  if (!state) throw new Response("Not Found", { status: 404 });
  return new Response(new Uint8Array(await state.render()), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "inline",
      "Cache-Control": "no-store",
    },
  });
}
