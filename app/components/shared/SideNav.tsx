import type { ReactNode } from "react";
import { Link } from "react-router";

import { KernStack } from "./kern/KernStack";

import "./SideNav.css";

export type SideNavItem = {
  label: string;
  icon: ReactNode;
  // Items without a destination are shown but do not navigate yet.
  to?: string;
  current?: boolean;
};

type SideNavProps = {
  label: string;
  items: SideNavItem[];
};

export function SideNav({ label, items }: Readonly<SideNavProps>) {
  return (
    <nav aria-label={label} className="side-nav">
      <KernStack as="ul" gap="sm">
        {items.map(({ label: itemLabel, icon, to, current }) => (
          <li key={itemLabel}>
            {to ? (
              <Link
                to={to}
                className="side-nav__item kern-link"
                aria-current={current ? "page" : undefined}
              >
                {icon}
                {itemLabel}
              </Link>
            ) : (
              <span className="side-nav__item side-nav__item--static">
                {icon}
                {itemLabel}
              </span>
            )}
          </li>
        ))}
      </KernStack>
    </nav>
  );
}
