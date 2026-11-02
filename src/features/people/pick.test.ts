import { describe, expect, it } from "vitest";

import { decodePick, encodePick, pickNames, withPersonRenamed, withRoleToggled } from "./pick";

describe("person picks", () => {
  it("round-trips people and roles through clause values", () => {
    const pick = { who: ["me", "8"], roles: ["solo" as const] };
    const values = encodePick(pick);
    expect(values).toEqual(["me@solo", "8@solo"]);
    expect(decodePick(values)).toEqual(pick);
    expect(pickNames(pick)).toBe("me, person 8");
  });

  it("roles start all on; unticking one with no one picked means anyone in the rest", () => {
    const pick = withRoleToggled(decodePick(null), "background");
    expect(encodePick(pick)).toEqual(["@solo", "@group"]);
  });

  it("unticking the last role turns all back on", () => {
    let pick = decodePick(["me@solo"]);
    pick = withRoleToggled(pick, "solo");
    expect(encodePick(pick)).toEqual(["me"]);
  });

  it("a renamed person stays picked with their roles", () => {
    const pick = withPersonRenamed(decodePick(["8@group"]), "8", "Ola");
    expect(encodePick(pick)).toEqual(["Ola@group"]);
  });
});
