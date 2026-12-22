import type { BreadcrumbItem } from "~/components/shared/Breadcrumb";
import { OVERVIEW_PATH } from "~/lib/web/paths";

// Verhandlungstermin-Finder › Übersicht › Erstellen der Terminanfrage, as in the design.
export const createTerminBreadcrumbs = [
  { label: "Übersicht", href: OVERVIEW_PATH },
  { label: "Erstellen der Terminanfrage" },
] satisfies BreadcrumbItem[];
