import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { clearCommandsForTest, executeCommand } from "../../registry/commands";
import { useAppStore } from "../../state/store";
import { registerThemes } from "./index";

const saved = new Map<string, string>();
const run = (name: string) => executeCommand(`theme.${name}`, { store: useAppStore });
const current = () => document.documentElement.dataset.theme;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 12));
  vi.stubGlobal("document", { documentElement: { dataset: {} } });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
});

afterEach(() => {
  saved.clear();
  clearCommandsForTest();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("respects the old seasonal preference and remembers an explicit choice across launches", () => {
  registerThemes();
  expect(current()).toBe("christmas");
  run("silver");
  clearCommandsForTest();
  registerThemes();
  expect(current()).toBe("silver");
  run("christmas");
  expect(current()).toBe("christmas");
  run("christmas");
  expect(current()).toBe("silver");
  run("amber");
  expect(current()).toBe("amber");
});

it("keeps a previous Christmas opt-out when upgrading", () => {
  saved.set("imgvwr.theme", JSON.stringify({ christmas: "off" }));
  registerThemes();
  expect(current()).toBe("amber");
});

it("uses Amber by default outside December", () => {
  vi.setSystemTime(new Date(2026, 6, 6));
  registerThemes();
  expect(current()).toBe("amber");
});
