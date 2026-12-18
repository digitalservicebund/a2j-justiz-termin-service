import { redirect } from "react-router";

import { ADMIN_PATH } from "~/lib/web/paths";

// The former pages of the administration: the lists of users and domains, their edit pages, and the
// page that added any user. Old links and bookmarks lead to the administration page, which checks
// that the user may see it.
export function loader() {
  return redirect(ADMIN_PATH);
}

export function action() {
  return redirect(ADMIN_PATH);
}
