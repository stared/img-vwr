import { expect, it } from "vitest";
import { chosenPortrait, withPortrait } from "./portraits";

it("keeps a picked face across regrouping and falls back when absent", () => {
  const choices = withPortrait({}, { chips: ["a", "b"] }, "b");
  expect(chosenPortrait({ chips: ["c", "b", "a"] }, choices)).toBe("b");
  expect(chosenPortrait({ chips: ["a", "c"] }, choices)).toBeNull();
});

it("uses the latest choice after a merge and resets only that person", () => {
  const choices = { a: 10, b: 20, other: 30 };
  const person = { chips: ["b", "a"] };
  expect(chosenPortrait(person, choices)).toBe("b");
  expect(withPortrait(choices, person, null)).toEqual({ other: 30 });
});
