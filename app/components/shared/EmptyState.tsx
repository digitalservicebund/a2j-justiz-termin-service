import type { ReactNode } from "react";

import "./EmptyState.css";

// What a list shows when it has no entries: a sentence in a grey block, and no empty table, whose
// header a screen reader would announce without any row to follow.
export function EmptyState({
  children,
  action,
}: Readonly<{ children: string; action?: ReactNode }>) {
  return (
    <div className="empty-state">
      <p className="kern-body kern-m-none">{children}</p>
      {action}
    </div>
  );
}
