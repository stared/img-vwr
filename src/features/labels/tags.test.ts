import { expect, it } from "vitest";

import { collectionTags, matchingTags, tagSuggestions } from "./tags";

it("suggests only tags in the collection, most common first", () => {
  const tags = collectionTags([{ path: "a" }, { path: "b" }], {
    a: { stars: null, tags: ["Alps", "travel"] },
    b: { stars: null, tags: ["travel"] },
    c: { stars: null, tags: ["elsewhere"] },
  });
  expect(tags).toEqual(["travel", "Alps"]);
});

it("ranks exact and prefix matches before substrings, preserving spelling", () => {
  expect(matchingTags(["overseas", "Seaside", "Sea", "other"], " SEA ")).toEqual([
    "Sea", "Seaside", "overseas",
  ]);
});

it("allows creating a shorter tag and avoids duplicate exact options", () => {
  expect(tagSuggestions(["Seaside"], "Sea")).toEqual([
    { value: "Seaside", create: false },
    { value: "Sea", create: true },
  ]);
  expect(tagSuggestions(["Sea"], " Sea ")).toEqual([{ value: "Sea", create: false }]);
  expect(tagSuggestions([], "new")).toEqual([{ value: "new", create: true }]);
});
