import type { UserRole } from "~/core/domain/user";

// How the administration page sorts and filters its two tables. The choice comes from a GET form,
// so it lives in the query string; anything unknown falls back to the default.

export const USER_SORT = "sortierung";
export const ROLE_FILTER = "rolle";
export const DOMAIN_SORT = "domain-sortierung";

// The two kinds of person: an administrator, or a judge, whom the page calls "Gericht".
export type AdminRole = "admin" | "gericht";

export const roleLabels: Record<AdminRole, string> = { admin: "Admin", gericht: "Gericht" };

// An administrator may also do whatever a judge does, so admin wins.
export const roleOf = (roles: readonly UserRole[]): AdminRole =>
  roles.includes("admin") ? "admin" : "gericht";

export const userSortOptions = [
  { value: "admin-zuerst", label: "Rolle: Admin zuerst" },
  { value: "gericht-zuerst", label: "Rolle: Gericht zuerst" },
  { value: "e-mail-a-z", label: "E‑Mail-Adresse: Von A nach Z" },
  { value: "e-mail-z-a", label: "E‑Mail-Adresse: Von Z nach A" },
] as const;

export const roleFilterOptions = [
  { value: "alle", label: "Alle Rollen" },
  { value: "admin", label: "Admin" },
  { value: "gericht", label: "Gericht" },
] as const;

export const domainSortOptions = [
  { value: "a-z", label: "Domain: Von A nach Z" },
  { value: "z-a", label: "Domain: Von Z nach A" },
] as const;

type Value<T extends ReadonlyArray<{ value: string }>> = T[number]["value"];

export type ListOptions = {
  userSort: Value<typeof userSortOptions>;
  role: Value<typeof roleFilterOptions>;
  domainSort: Value<typeof domainSortOptions>;
};

function pick<T extends ReadonlyArray<{ value: string }>>(
  options: T,
  value: string | null,
): Value<T> {
  return (options.find((option) => option.value === value) ?? options[0]).value;
}

export function parseListOptions(params: URLSearchParams): ListOptions {
  return {
    userSort: pick(userSortOptions, params.get(USER_SORT)),
    role: pick(roleFilterOptions, params.get(ROLE_FILTER)),
    domainSort: pick(domainSortOptions, params.get(DOMAIN_SORT)),
  };
}

const compare = (a: string, b: string) => a.localeCompare(b, "de");

// Within a role the people are in the order of their addresses.
export function sortUsers<T extends { email: string; role: AdminRole }>(
  users: readonly T[],
  sort: ListOptions["userSort"],
): T[] {
  const byEmail = (a: T, b: T) => compare(a.email, b.email);
  const first = (role: AdminRole) => (a: T, b: T) =>
    Number(b.role === role) - Number(a.role === role) || byEmail(a, b);
  const comparators: Record<ListOptions["userSort"], (a: T, b: T) => number> = {
    "admin-zuerst": first("admin"),
    "gericht-zuerst": first("gericht"),
    "e-mail-a-z": byEmail,
    "e-mail-z-a": (a, b) => byEmail(b, a),
  };
  return [...users].sort(comparators[sort]);
}

export function sortDomains<T extends { domain: string }>(
  domains: readonly T[],
  sort: ListOptions["domainSort"],
): T[] {
  const sorted = [...domains].sort((a, b) => compare(a.domain, b.domain));
  return sort === "z-a" ? sorted.reverse() : sorted;
}
