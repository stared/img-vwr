import { mockConvertFileSrc } from "@tauri-apps/api/mocks";
import { afterEach, expect, it, vi } from "vitest";

import { developFrameUrl } from "./index";

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ["windows", "http://develop.localhost/42"],
  ["macos", "develop://localhost/42"],
  ["linux", "develop://localhost/42"],
] as const)("routes Darkroom previews to the native protocol on %s", (os, expected) => {
  vi.stubGlobal("window", {});
  mockConvertFileSrc(os);
  expect(developFrameUrl(42)).toBe(expected);
});
