import type { UserRole } from "~/core/domain/user";

// How the administration page sorts and filters its two tables. The choice comes from a GET form,
// so it lives in the query string; anything unknown falls back to the default.

export const USER_SORT = "sortierung";
export const ROLE_FILTER = "rolle";
export const COURT_FILTER = "gericht";
export const DOMAIN_SORT = "domain-sortierung";

// The two roles, as the database names them (UserRole). A person can have both.
export type AdminRole = "admin" | "richter";

export const roleLabels: Record<AdminRole, string> = { admin: "Admin", richter: "Richter:in" };

// The roles of a person in the page's words, administrator first.
export const rolesOf = (roles: readonly UserRole[]): AdminRole[] => [
  ...(roles.includes("admin") ? (["admin"] as const) : []),
  ...(roles.includes("richter") ? (["richter"] as const) : []),
];

export const roleText = (roles: readonly AdminRole[]) =>
  roles.map((role) => roleLabels[role]).join(", ");

export const userSortOptions = [
  { value: "admin-zuerst", label: "Rolle: Admin zuerst" },
  { value: "richter-zuerst", label: "Rolle: Richter:in zuerst" },
  { value: "gericht-a-z", label: "Gericht: Von A nach Z" },
  { value: "gericht-z-a", label: "Gericht: Von Z nach A" },
  { value: "name-a-z", label: "Name: Von A nach Z" },
  { value: "name-z-a", label: "Name: Von Z nach A" },
  { value: "e-mail-a-z", label: "E‑Mail: Von A nach Z" },
  { value: "e-mail-z-a", label: "E‑Mail: Von Z nach A" },
] as const;

export const roleFilterOptions = [
  { value: "alle", label: "Alle Rollen" },
  { value: "admin", label: "Nur Admin" },
  { value: "richter", label: "Nur Richter:in" },
] as const;

export const courtFilterOptions = [
  { value: "alle", label: "Alle Gerichte" },
  { value: "echte", label: "Nur echte Gerichte" },
  { value: "testgericht", label: "Nur Testgericht" },
] as const;

export const domainSortOptions = [
  { value: "a-z", label: "Domain: Von A nach Z" },
  { value: "z-a", label: "Domain: Von Z nach A" },
  { value: "gericht-a-z", label: "Gericht: Von A nach Z" },
  { value: "gericht-z-a", label: "Gericht: Von Z nach A" },
] as const;

type Value<T extends ReadonlyArray<{ value: string }>> = T[number]["value"];

export type ListOptions = {
  userSort: Value<typeof userSortOptions>;
  role: Value<typeof roleFilterOptions>;
  court: Value<typeof courtFilterOptions>;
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
    court: pick(courtFilterOptions, params.get(COURT_FILTER)),
    domainSort: pick(domainSortOptions, params.get(DOMAIN_SORT)),
  };
}

const compare = (a: string, b: string) => a.localeCompare(b, "de");

// Who the filters let through: everyone, or those who have the role (someone with both roles is
// in either); everyone, only the people at a real court, or only those at Testgericht. A person
// without a court is at no real court.
export function filterUsers<T extends { roles: readonly AdminRole[]; courtCode: string | null }>(
  users: readonly T[],
  { role, court }: Pick<ListOptions, "role" | "court">,
  testgericht: string,
): T[] {
  return users.filter(
    (user) =>
      (role === "alle" || user.roles.includes(role)) &&
      (court === "alle" ||
        (court === "testgericht"
          ? user.courtCode === testgericht
          : user.courtCode !== null && user.courtCode !== testgericht)),
  );
}

// Within the same role, court or name the people are in the order of their addresses. People
// without a name, or without a court, come last in both directions. "Admin zuerst" puts everyone
// with the role admin first, "Richter:in zuerst" everyone who is a judge.
export function sortUsers<
  T extends { name: string; email: string; roles: readonly AdminRole[]; court: string | null },
>(users: readonly T[], sort: ListOptions["userSort"]): T[] {
  const byEmail = (a: T, b: T) => compare(a.email, b.email);
  const by = (key: (user: T) => string, direction: 1 | -1) => (a: T, b: T) =>
    Number(key(a) === "") - Number(key(b) === "") ||
    direction * compare(key(a), key(b)) ||
    byEmail(a, b);
  const first = (role: AdminRole) => (a: T, b: T) =>
    Number(b.roles.includes(role)) - Number(a.roles.includes(role)) || byEmail(a, b);
  const name = (user: T) => user.name;
  const court = (user: T) => user.court ?? "";
  const comparators: Record<ListOptions["userSort"], (a: T, b: T) => number> = {
    "admin-zuerst": first("admin"),
    "richter-zuerst": first("richter"),
    "name-a-z": by(name, 1),
    "name-z-a": by(name, -1),
    "e-mail-a-z": byEmail,
    "e-mail-z-a": (a, b) => byEmail(b, a),
    "gericht-a-z": by(court, 1),
    "gericht-z-a": by(court, -1),
  };
  return [...users].sort(comparators[sort]);
}

// By domain, or by the name of the court; domains at the same court are in the order of their
// names, and a domain without a court comes last in both directions.
export function sortDomains<T extends { domain: string; court: string | null }>(
  domains: readonly T[],
  sort: ListOptions["domainSort"],
): T[] {
  const byDomain = (a: T, b: T) => compare(a.domain, b.domain);
  const byCourt = (direction: 1 | -1) => (a: T, b: T) =>
    Number(a.court === null) - Number(b.court === null) ||
    direction * compare(a.court ?? "", b.court ?? "") ||
    byDomain(a, b);
  const comparators: Record<ListOptions["domainSort"], (a: T, b: T) => number> = {
    "a-z": byDomain,
    "z-a": (a, b) => byDomain(b, a),
    "gericht-a-z": byCourt(1),
    "gericht-z-a": byCourt(-1),
  };
  return [...domains].sort(comparators[sort]);
}
