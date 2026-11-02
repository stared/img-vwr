import { describe, expect, it } from "vitest";

import { decodePick, describePick, encodePick, withPersonRenamed, withRoleToggled } from "./pick";

describe("person picks", () => {
  it("round-trips people and roles through clause values", () => {
    const pick = { who: ["me", "8"], roles: ["solo" as const] };
    const values = encodePick(pick);
    expect(values).toEqual(["me@solo", "8@solo"]);
    expect(decodePick(values)).toEqual(pick);
    expect(describePick(values ?? "any")).toBe("me, person 8 · solo");
  });

  it("a role alone means anyone in that role", () => {
    const pick = withRoleToggled(decodePick(null), "background");
    expect(encodePick(pick)).toEqual(["@background"]);
    expect(describePick(["@background"])).toBe("anyone · background");
  });

  it("every role picked is no restriction", () => {
    let pick = decodePick(["me"]);
    for (const role of ["solo", "group", "background"] as const) pick = withRoleToggled(pick, role);
    expect(encodePick(pick)).toEqual(["me"]);
  });

  it("a renamed person stays picked with their roles", () => {
    const pick = withPersonRenamed(decodePick(["8@group"]), "8", "Ola");
    expect(encodePick(pick)).toEqual(["Ola@group"]);
  });
});
