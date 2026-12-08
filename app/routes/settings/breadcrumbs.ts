import type { BreadcrumbItem } from "~/components/shared/Breadcrumb";

// The form of a Sitzungstag keeps the crumb of the settings, as in the design.
export const settingsBreadcrumbs = [{ label: "Einstellungen" }] satisfies BreadcrumbItem[];

// Every page of the setup (Einrichtung) has the same crumb, as in the design.
export const setupBreadcrumbs = [{ label: "Einrichtung" }] satisfies BreadcrumbItem[];
