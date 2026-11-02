import type { SelectValues } from "../../state/query";

/** How a person sits in the frame: the only subject, one of several, or small behind them. */
export const ROLES = ["solo", "group", "background"] as const;
export type Role = (typeof ROLES)[number];

export const ANYONE = "anyone";

/** A person clause: who, and in which roles (none = any role). */
export interface PersonPick {
  who: "any" | string[];
  roles: Role[];
}

/* A role-qualified value is "id@role"; "@role" is anyone in that role. A photo's channel values carry all three forms. */

const isRole = (s: string): s is Role => (ROLES as readonly string[]).includes(s);

export function qualified(id: string, role: Role): string {
  return `${id}@${role}`;
}

export function decodePick(values: SelectValues | null): PersonPick {
  if (values === null) return { who: [], roles: [] };
  if (values === "any") return { who: "any", roles: [] };
  const ids: string[] = [];
  const roles: Role[] = [];
  let anyone = false;
  for (const v of values) {
    const at = v.lastIndexOf("@");
    const role = v.slice(at + 1);
    const id = at < 0 || !isRole(role) ? v : v.slice(0, at);
    if (at >= 0 && isRole(role) && !roles.includes(role)) roles.push(role);
    if (id === "") anyone = true;
    else if (!ids.includes(id)) ids.push(id);
  }
  return { who: anyone ? "any" : ids, roles };
}

/** null = no clause. Every role picked is the same as no restriction. */
export function encodePick(pick: PersonPick): SelectValues | null {
  const roles = pick.roles.length === ROLES.length ? [] : pick.roles;
  if (pick.who !== "any" && pick.who.length === 0) return null;
  if (roles.length === 0) return pick.who;
  const ids = pick.who === "any" ? [""] : pick.who;
  return ids.flatMap((id) => roles.map((role) => qualified(id, role)));
}

/** Picking a role with no one picked yet means anyone in that role. */
export function withRoleToggled(pick: PersonPick, role: Role): PersonPick {
  const roles = pick.roles.includes(role)
    ? pick.roles.filter((r) => r !== role)
    : ROLES.filter((r) => r === role || pick.roles.includes(r));
  const who = pick.who !== "any" && pick.who.length === 0 ? "any" : pick.who;
  return { who, roles };
}

/** Anyone and named people exclude each other, as in every other value menu. */
export function withPersonToggled(pick: PersonPick, id: string): PersonPick {
  const ids = pick.who === "any" ? [] : pick.who;
  return { ...pick, who: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] };
}

export function withAnyoneToggled(pick: PersonPick): PersonPick {
  return { ...pick, who: pick.who === "any" ? [] : "any" };
}

export function withPersonRenamed(pick: PersonPick, from: string, to: string): PersonPick {
  if (pick.who === "any") return pick;
  return { ...pick, who: pick.who.map((id) => (id === from ? to : id)) };
}

/** A named person's id is their name, an unnamed one's an ordinal. */
export function personIdLabel(id: string): string {
  return /^\d+$/.test(id) ? `person ${id}` : id;
}

export function describePick(values: SelectValues): string {
  const { who, roles } = decodePick(values);
  const names = who === "any" ? ANYONE : who.map(personIdLabel).join(", ");
  return roles.length === 0 ? names : `${names} · ${roles.join(", ")}`;
}
