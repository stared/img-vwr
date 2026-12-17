import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ImageMeta } from "../ipc";
import { initialState, useAppStore } from "./store";

const a = { path: "/a.jpg", name: "a.jpg", size: 42, modifiedMs: 1, formatHint: "jpg" };
const b = { ...a, path: "/b.jpg", name: "b.jpg" };
const meta: ImageMeta = {
  width: 10, height: 20, format: "jpg", fileSize: a.size, modifiedMs: a.modifiedMs,
  exif: null, grade: null,
};
const state = useAppStore.getState;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => setTimeout(() => fn(16), 16));
  useAppStore.setState({ ...initialState, status: "loaded", entries: [a, b], epoch: 1 });
});

afterEach(() => {
  vi.runAllTimers();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useAppStore.setState(initialState);
});

it("publishes one update per burst, keeping the latest result for each path", () => {
  const listener = vi.fn();
  const unsubscribe = useAppStore.subscribe(listener);
  state().thumbReady(a.path, "old", 1);
  state().thumbReady(b.path, "second", 1);
  state().thumbReady(a.path, "new", 1);
  expect(listener).not.toHaveBeenCalled();
  vi.advanceTimersByTime(16);
  unsubscribe();
  expect(listener).toHaveBeenCalledTimes(1);
  expect(state().thumbs).toEqual({ [a.path]: "new", [b.path]: "second" });
});

it("drops queued results and late events from a previous folder", () => {
  state().thumbReady(a.path, "stale", 1);
  state().metaBatchReady([{ path: a.path, meta }], 1);
  useAppStore.setState({ epoch: 2 });
  state().thumbFailed(a.path, "too late", 1);
  state().thumbReady(b.path, "new", 2);
  vi.runAllTimers();
  expect(state().thumbs).toEqual({ [b.path]: "new" });
  expect(state().thumbErrors).toEqual({});
  expect(state().meta).toEqual({});
});

it("invalidates changed files while keeping unrelated pending results", () => {
  useAppStore.setState({ meta: { [a.path]: meta } });
  state().thumbFailed(a.path, "old decode failed", 1);
  state().thumbReady(b.path, "still valid", 1);
  state().folderChanged([{ ...a, modifiedMs: 2 }, { ...b }], 1);
  expect(state().meta).toEqual({});
  const replacement = { ...meta, modifiedMs: 2, width: 30 };
  state().metaBatchReady([{ path: a.path, meta: replacement }, { path: a.path, meta }], 1);
  state().thumbReady(a.path, "replacement", 1);
  vi.runAllTimers();
  expect(state().thumbs).toEqual({ [a.path]: "replacement", [b.path]: "still valid" });
  expect(state().thumbErrors).toEqual({});
  expect(state().meta[a.path]).toEqual(replacement);
});
