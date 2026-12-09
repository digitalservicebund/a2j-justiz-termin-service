import type { ReactNode } from "react";
import { Link } from "react-router";

import { OVERVIEW_PATH } from "~/lib/web/paths";

import { KernIcon } from "./kern/KernIcon";
import { classNames, clusterClassName } from "./kern/layout";

// A small link back to the page above, with an arrow, right below a page's banner or heading.
export function BackLink({ to, children }: Readonly<{ to: string; children: ReactNode }>) {
  return (
    <Link
      className={classNames(
        "kern-link",
        clusterClassName({ inline: true, wrap: false, gap: "xxs", align: "center" }),
      )}
      to={to}
    >
      <KernIcon name="arrow-back" size="small" />
      {children}
    </Link>
  );
}

// The small link back to the judge's overview, right below a page's banner.
export function OverviewLink() {
  return <BackLink to={OVERVIEW_PATH}>Zur Übersicht</BackLink>;
}
