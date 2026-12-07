import { Link } from "react-router";

import { OVERVIEW_PATH } from "~/lib/web/paths";

import { KernIcon } from "./kern/KernIcon";
import { classNames, clusterClassName } from "./kern/layout";

// The small link back to the judge's overview, right below a page's banner.
export function OverviewLink() {
  return (
    <Link
      className={classNames(
        "kern-link",
        clusterClassName({ inline: true, wrap: false, gap: "xxs", align: "center" }),
      )}
      to={OVERVIEW_PATH}
    >
      <KernIcon name="arrow-back" size="small" />
      Zur Übersicht
    </Link>
  );
}
