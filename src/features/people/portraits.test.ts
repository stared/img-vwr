import { expect, it } from "vitest";
import { automaticPortrait, chosenPortrait, withPortrait } from "./portraits";

const person = (...crops: string[]) => ({
  chips: crops.map((crop) => ({ crop, likeness: 1, size: 0.3, background: false })),
});

it("keeps a picked face across regrouping and falls back when absent", () => {
  const choices = withPortrait({}, person("a", "b"), "b");
  expect(chosenPortrait(person("c", "b", "a"), choices)).toBe("b");
  expect(chosenPortrait(person("a", "c"), choices)).toBeNull();
});

it("uses the latest choice after a merge and resets only that person", () => {
  const choices = { a: 10, b: 20, other: 30 };
  const merged = person("b", "a");
  expect(chosenPortrait(merged, choices)).toBe("b");
  expect(withPortrait(choices, merged, null)).toEqual({ other: 30 });
});

it("balances likeness against size while preferring foreground faces", () => {
  const chips = [
    { crop: "group", likeness: 0.95, size: 0.15, background: false },
    { crop: "close", likeness: 0.75, size: 0.55, background: false },
    { crop: "distant", likeness: 1, size: 0.08, background: true },
  ];
  expect(automaticPortrait(chips, 0)).toBe("group");
  expect(automaticPortrait(chips, 25)).toBe("group");
  expect(automaticPortrait(chips, 50)).toBe("close");
  expect(automaticPortrait(chips.slice(2), 0)).toBe("distant");
  expect(automaticPortrait(person("b", "a").chips, 100)).toBe("a");
});
