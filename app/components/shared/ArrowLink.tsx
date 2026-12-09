import { Link } from "react-router";

import { KernIcon } from "./kern/KernIcon";
import { KernLink } from "./kern/KernLink";

import "./ArrowLink.css";

// The arrow in the column "Aktionen" of a table that opens the page of its row. Only the arrow
// shows; the label names the row for assistive technology.
export function ArrowLink({ to, label }: Readonly<{ to: string; label: string }>) {
  return (
    <KernLink as={Link} to={to} noVisitedState className="arrow-link">
      <KernIcon name="arrow-forward" />
      <span className="kern-sr-only">{label}</span>
    </KernLink>
  );
}
