import { expect, it } from "vitest";
import { folderCrumbs } from "./paths";

it("keeps drive roots absolute and preserves Unicode folder names", () => {
  expect(folderCrumbs("D:\\Zdjęcia\\冬\\")).toEqual([
    { label: "D:", path: "D:\\" },
    { label: "Zdjęcia", path: "D:\\Zdjęcia" },
    { label: "冬", path: "D:\\Zdjęcia\\冬" },
  ]);
});

it("never navigates above a network share", () => {
  expect(folderCrumbs("\\\\nas\\photos\\2026").map(c => c.path)).toEqual([
    "\\\\nas\\photos\\", "\\\\nas\\photos\\2026",
  ]);
});

it("preserves Unix backslashes and root", () => {
  expect(folderCrumbs("/a\\b/c")[0]).toEqual({ label: "a\\b", path: "/a\\b" });
  expect(folderCrumbs("/")).toEqual([{ label: "/", path: "/" }]);
});
