import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DevelopSettings, DevelopState } from "../ipc";
import {
  baselineOf,
  FULL_CROP,
  isCropped,
  isNeutral,
  loupeCovers,
  LOUPE_MARGIN,
  loupeRegion,
  nextCaption,
  pastedSettings,
  needsDetail,
  needsDevelopedFrame,
  nextPreset,
  PARAM_KEYS,
  PARAM_SPECS,
  presetOf,
  previewEdge,
  regionsDiffer,
  visibleRegion,
  useDevelopStore,
  type Session,
} from "./develop";
import type { Preset } from "../ipc";

const asShot = { temperature: 5313.8, tint: 15.6 };

const neutralSettings: DevelopSettings = {
  whiteBalance: asShot,
  params: {
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    rolloff: 0,
    vibrance: 0,
    saturation: 0,
  },
  crop: FULL_CROP,
  basis: "flat",
};

function session(over: Partial<Session> = {}, info: Partial<DevelopState> = {}): Session {
  return {
    path: "/photos/DSC_0008.NEF",
    info: {
      width: 6048,
      height: 4032,
      asShot,
      settings: neutralSettings,
      rendering: "sceneReferred",
      balanceMode: null,
      edited: false,
      needsRender: false,
      ...info,
    },
    settings: neutralSettings,
    frame: null,
    detail: null,
    detailing: false,
    loupeFrame: null,
    louping: false,
    picking: false,
    overlay: "none",
    rendering: false,
    dirty: false,
    error: null,
    ...over,
  };
}

describe("previewEdge", () => {
  it("scales with the viewport and the display density", () => {
    expect(previewEdge(1000, 2)).toBe(2000);
    expect(previewEdge(1000, 1)).toBe(1200); // floor
  });

  it("stays within bounds so a huge window cannot force a full-res render", () => {
    expect(previewEdge(4000, 2)).toBe(3000);
    expect(previewEdge(100, 1)).toBe(1200);
  });
});

describe("isNeutral", () => {
  it("is true for an untouched image at its as-shot white balance", () => {
    expect(isNeutral(session())).toBe(true);
  });

  it("notices any moved slider", () => {
    const edited = session({
      settings: { ...neutralSettings, params: { ...neutralSettings.params, exposure: 0.3 } },
    });
    expect(isNeutral(edited)).toBe(false);
  });

  it("notices a white balance moved away from as shot", () => {
    const warmed = session({
      settings: { ...neutralSettings, whiteBalance: { temperature: 7000, tint: 15.6 } },
    });
    expect(isNeutral(warmed)).toBe(false);
  });

  it("treats the camera's own temperature as neutral, not 6500 K", () => {
    expect(isNeutral(session())).toBe(true);
  });
});

describe("needsDevelopedFrame", () => {
  it("is false with no session at all", () => {
    expect(needsDevelopedFrame(null)).toBe(false);
  });

  it("is true for a format the webview cannot decode, even unedited", () => {
    expect(needsDevelopedFrame(session({}, { needsRender: true }))).toBe(true);
  });

  it("is false for an untouched JPEG, which the webview shows directly", () => {
    expect(needsDevelopedFrame(session())).toBe(false);
  });

  it("becomes true for a JPEG once it is edited", () => {
    const edited = session({
      settings: { ...neutralSettings, params: { ...neutralSettings.params, contrast: 20 } },
    });
    expect(needsDevelopedFrame(edited)).toBe(true);
  });

  it("becomes true for a JPEG once it is cropped, sliders untouched", () => {
    // Guards: a crop is the one edit outside the params, and used to silently not apply.
    const cropped = session({
      settings: {
        ...neutralSettings,
        crop: { ...FULL_CROP, x: 0.1, y: 0.1, width: 0.5, height: 0.5, angle: 0 },
      },
    });
    expect(needsDevelopedFrame(cropped)).toBe(true);
    // A straighten alone changes the pixels just as surely.
    const turned = session({
      settings: { ...neutralSettings, crop: { ...FULL_CROP, x: 0, y: 0, width: 1, height: 1, angle: 1.5 } },
    });
    expect(needsDevelopedFrame(turned)).toBe(true);
  });
});

describe("visibleRegion", () => {
  const image = { width: 6000, height: 4000 };

  it("is the whole frame when the image fits the canvas", () => {
    // Fitted: scale puts the full width in the canvas.
    const view = { scale: 1000 / 6000, tx: 0, ty: 0 };
    const region = visibleRegion(view, image, { width: 1000, height: 667 });
    expect(region.x).toBeCloseTo(0);
    expect(region.width).toBeCloseTo(1);
  });

  it("narrows to what is on screen when zoomed in", () => {
    // 1:1 on a 1000px canvas shows a sixth of a 6000px-wide image.
    const view = { scale: 1, tx: 0, ty: 0 };
    const region = visibleRegion(view, image, { width: 1000, height: 500 });
    expect(region.width).toBeCloseTo(1 / 6);
    expect(region.height).toBeCloseTo(1 / 8);
  });

  it("follows the pan offset", () => {
    const view = { scale: 1, tx: -3000, ty: -2000 };
    const region = visibleRegion(view, image, { width: 1000, height: 500 });
    expect(region.x).toBeCloseTo(0.5);
    expect(region.y).toBeCloseTo(0.5);
  });

  it("never runs past the edge of the image", () => {
    const view = { scale: 1, tx: -5800, ty: -3900 };
    const region = visibleRegion(view, image, { width: 1000, height: 500 });
    expect(region.x + region.width).toBeLessThanOrEqual(1.0001);
    expect(region.y + region.height).toBeLessThanOrEqual(1.0001);
  });

  it("degrades to the full frame rather than dividing by zero", () => {
    expect(visibleRegion({ scale: 0, tx: 0, ty: 0 }, image, { width: 100, height: 100 })).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
  });
});

describe("needsDetail", () => {
  const image = { width: 6000 };

  it("is false while the preview still out-resolves the screen", () => {
    // A 3000px preview of a 6000px image resolves down to scale 0.5.
    expect(needsDetail({ scale: 0.2 }, { width: 3000 }, image)).toBe(false);
    expect(needsDetail({ scale: 0.5 }, { width: 3000 }, image)).toBe(false);
  });

  it("is true once the preview is being magnified", () => {
    expect(needsDetail({ scale: 1 }, { width: 3000 }, image)).toBe(true);
  });

  it("is false for a degenerate frame or image", () => {
    expect(needsDetail({ scale: 4 }, { width: 0 }, image)).toBe(false);
    expect(needsDetail({ scale: 4 }, { width: 100 }, { width: 0 })).toBe(false);
  });
});

describe("regionsDiffer", () => {
  const base = { x: 0.2, y: 0.2, width: 0.3, height: 0.3 };

  it("ignores sub-percent drift, so panning does not thrash the renderer", () => {
    expect(regionsDiffer(base, { ...base, x: 0.205 })).toBe(false);
  });

  it("notices a real move", () => {
    expect(regionsDiffer(base, { ...base, x: 0.4 })).toBe(true);
    expect(regionsDiffer(base, { ...base, width: 0.5 })).toBe(true);
  });
});

describe("presets", () => {
  // Presets share identity sliders; what tells them apart is the look each selects.
  const flat: Preset = {
    id: "flat",
    label: "flat",
    note: "no look",
    params: neutralSettings.params,
  };
  const nikon: Preset = {
    id: "nikon",
    label: "nikon",
    note: "camera look",
    params: neutralSettings.params,
  };
  const catalog = [flat, nikon];

  it("names the preset the settings are currently sitting on, by look", () => {
    expect(presetOf({ ...neutralSettings, look: "nikon" }, catalog)?.id).toBe("nikon");
    expect(presetOf({ ...neutralSettings, look: "flat" }, catalog)?.id).toBe("flat");
    // Settings from before the look existed read as no look at all.
    expect(presetOf(neutralSettings, catalog)?.id).toBe("flat");
  });

  it("names nothing once a slider has moved off one", () => {
    expect(
      presetOf(
        {
          ...neutralSettings,
          look: "nikon",
          params: { ...neutralSettings.params, shadows: -12 },
        },
        catalog,
      ),
    ).toBeNull();
  });

  it("cycles through the catalog from a preset", () => {
    expect(nextPreset(flat, flat, catalog)?.id).toBe("nikon");
    expect(nextPreset(nikon, nikon, catalog)?.id).toBe("flat");
  });

  it("goes back to the basis from an edited state, not on round the cycle", () => {
    expect(nextPreset(null, nikon, catalog)?.id).toBe("nikon");
  });

  it("has nothing to move to when the catalog has not arrived", () => {
    expect(nextPreset(null, null, [])).toBeNull();
  });

  it("measures deviation from the stored basis, and holds it as sliders move", () => {
    const edited = { ...neutralSettings, params: { ...nikon.params, exposure: 1.4 }, basis: "nikon" };
    expect(baselineOf(edited, catalog)?.id).toBe("nikon");
  });

  it("takes the preset it is sitting on as the baseline, whatever the basis says", () => {
    const landed = { ...neutralSettings, params: flat.params, basis: "nikon" };
    expect(baselineOf(landed, catalog)?.id).toBe("flat");
  });

  it("has no baseline when the basis names a preset that is gone", () => {
    const orphan = { ...neutralSettings, params: { ...nikon.params, exposure: 1.4 }, basis: "kodachrome" };
    expect(baselineOf(orphan, catalog)).toBeNull();
  });
});

describe("the slider list", () => {
  // Two lists that must agree: one drives the panel, the other every preset comparison.
  it("covers every parameter exactly once", () => {
    expect(PARAM_SPECS.map((s) => s.key)).toEqual([...PARAM_KEYS]);
  });

  it("gives every slider a range that contains its neutral value", () => {
    for (const spec of PARAM_SPECS) {
      expect(spec.min).toBeLessThan(spec.max);
      expect(spec.min).toBeLessThanOrEqual(0);
      expect(spec.max).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("pastedSettings", () => {
  const settings = {
    ...neutralSettings,
    whiteBalance: { temperature: 2750, tint: 3 },
    params: { ...neutralSettings.params, exposure: 1.4, contrast: 36 },
    basis: "nikon",
    look: "nikon",
  };
  const copied = { settings, info: session().info };
  const target = {
    ...neutralSettings,
    whiteBalance: { temperature: 4200, tint: -6 },
    basis: "camera",
    look: "camera",
  };

  it("carries the look, the basis it is a variation of, and the balance that was set", () => {
    const pasted = pastedSettings(target, "sceneReferred", copied);
    expect(pasted.params).toEqual(settings.params);
    expect(pasted.basis).toBe("nikon");
    expect(pasted.look).toBe("nikon");
    expect(pasted.whiteBalance).toEqual(settings.whiteBalance);
  });

  it("leaves the target its own balance when the source was never changed from as shot", () => {
    const untouched = { ...copied, settings: { ...settings, whiteBalance: asShot } };
    expect(pastedSettings(target, "sceneReferred", untouched).whiteBalance).toEqual(target.whiteBalance);
  });

  it("carries only the sliders between a finished JPEG and a raw", () => {
    const jpeg = { settings, info: session({}, { rendering: "alreadyRendered" }).info };
    expect(pastedSettings(target, "sceneReferred", jpeg)).toEqual({ ...target, params: settings.params });
  });
});

describe("isCropped", () => {
  it("is false for the whole frame and true for anything else", () => {
    expect(isCropped(FULL_CROP)).toBe(false);
    expect(isCropped({ ...FULL_CROP, width: 0.5 })).toBe(true);
    // Straightening alone is a crop: the frame is turned even if nothing was trimmed.
    expect(isCropped({ ...FULL_CROP, angle: 2 })).toBe(true);
  });
});

describe("loupeRegion", () => {
  const frame = { width: 6048, height: 4032 };

  it("covers exactly as much of the image as fits at 1:1", () => {
    // 1:1 means 440 device pixels cover 440/6048 of the frame.
    const region = loupeRegion({ x: 0.5, y: 0.5 }, frame, 440);
    expect(region.width).toBeCloseTo(440 / 6048, 6);
    expect(region.height).toBeCloseTo(440 / 4032, 6);
  });

  it("centres on the point it is aimed at", () => {
    const region = loupeRegion({ x: 0.5, y: 0.5 }, frame, 440);
    expect(region.x + region.width / 2).toBeCloseTo(0.5, 6);
    expect(region.y + region.height / 2).toBeCloseTo(0.5, 6);
  });

  it("shows the corner rather than half a box of nothing", () => {
    const corner = loupeRegion({ x: 0, y: 0 }, frame, 440);
    expect(corner.x).toBe(0);
    expect(corner.y).toBe(0);
    const far = loupeRegion({ x: 1, y: 1 }, frame, 440);
    expect(far.x + far.width).toBeCloseTo(1, 6);
    expect(far.y + far.height).toBeCloseTo(1, 6);
  });

  it("shows the whole of an image smaller than the loupe", () => {
    const tiny = loupeRegion({ x: 0.5, y: 0.5 }, { width: 100, height: 80 }, 440);
    expect(tiny).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});

describe("the loupe's margin is what makes moving it smooth", () => {
  const frame = { width: 6048, height: 4032 };
  const WINDOW = 440;
  /** What is developed when the loupe is aimed at `at`. */
  const developed = (at: { x: number; y: number }) =>
    loupeRegion(at, frame, Math.round(WINDOW * LOUPE_MARGIN));
  /** What the window needs to fill itself, aimed at `at`. */
  const wanted = (at: { x: number; y: number }) => loupeRegion(at, frame, WINDOW);

  it("develops more than the window shows", () => {
    expect(developed({ x: 0.5, y: 0.5 }).width).toBeGreaterThan(wanted({ x: 0.5, y: 0.5 }).width);
  });

  it("covers the small movements that aiming is mostly made of", () => {
    const have = developed({ x: 0.5, y: 0.5 });
    // A nudge of a third of the window: no render, the window just slides.
    const nudge = wanted({ x: 0.5 + WINDOW / 3 / frame.width, y: 0.5 });
    expect(loupeCovers(have, nudge)).toBe(true);
  });

  it("asks for more once the aim has left the pixels in hand", () => {
    const have = developed({ x: 0.5, y: 0.5 });
    expect(loupeCovers(have, wanted({ x: 0.75, y: 0.5 }))).toBe(false);
    expect(loupeCovers(have, wanted({ x: 0.5, y: 0.9 }))).toBe(false);
  });

  it("counts a window at the frame's edge as covered", () => {
    // Both regions clamp to the same corner; an off-by-a-float would re-render on every drag there.
    expect(loupeCovers(developed({ x: 0, y: 0 }), wanted({ x: 0, y: 0 }))).toBe(true);
    expect(loupeCovers(developed({ x: 1, y: 1 }), wanted({ x: 1, y: 1 }))).toBe(true);
  });
});

describe("nextCaption", () => {
  it("reaches every state and comes back", () => {
    expect(nextCaption("briefly")).toBe("always");
    expect(nextCaption("always")).toBe("off");
    expect(nextCaption("off")).toBe("briefly");
  });
});

const native = vi.hoisted(() => ({
  developPresets: async () => [],
  developState: vi.fn(),
  developRender: vi.fn(),
  developSave: vi.fn(),
  developFocusPoint: vi.fn(),
}));

vi.mock("../ipc", async (original) => ({
  ...await original<typeof import("../ipc")>(),
  api: native,
}));

describe("Darkroom navigation", () => {
  const state = useDevelopStore.getState;
  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  beforeEach(() => {
    vi.useFakeTimers();
    native.developState.mockResolvedValue(session().info);
    native.developRender.mockResolvedValue({ token: 1 });
    native.developSave.mockResolvedValue(undefined);
  });
  afterEach(() => {
    state().close();
    useDevelopStore.setState({ warm: {} });
    vi.resetAllMocks();
    vi.useRealTimers();
  });

  it("rotates the preview locally and renders the final crop once", async () => {
    state().open("photo");
    await tick(200);
    state().setCropping(true);
    await tick();
    native.developRender.mockClear();
    for (let i = 1; i <= 100; i++) {
      state().straighten(i / 10);
      await tick();
    }
    const crop = state().session?.settings.crop;
    expect(crop?.angle).toBe(10);
    expect(native.developRender).not.toHaveBeenCalled();
    expect(native.developSave).toHaveBeenLastCalledWith("photo", expect.objectContaining({ crop }));
    state().setCropping(false);
    await tick();
    expect(native.developRender).toHaveBeenCalledTimes(1);
    expect(native.developRender.mock.calls[0]?.[1].crop).toEqual(crop);
  });

  it("renders perspective changes during cropping and restores the original on cancel", async () => {
    state().open("photo");
    await tick(200);
    state().setCropping(true);
    await tick();
    native.developRender.mockClear();
    state().straighten(4);
    state().setKeystone({ vertical: 3, horizontal: 0 });
    await tick();
    expect(native.developRender.mock.calls[0]?.[1].crop).toEqual({ ...FULL_CROP, vertical: 3 });
    state().cancelCrop();
    await tick();
    expect(state().cropping).toBe(false);
    expect(state().session?.settings.crop).toEqual(FULL_CROP);
    expect(native.developRender).toHaveBeenCalledTimes(2);
  });

  it("pastes onto the open photograph at once and saves the rest of the selection", async () => {
    state().open("photo");
    await tick(200);
    state().setTemperature(2750);
    state().copySettings();
    native.developSave.mockClear();
    const pasted = state().pasteSettings(["photo", "second", "third"]);
    await tick();
    await pasted;
    expect(native.developSave.mock.calls.map(([path]) => path)).toEqual(["photo", "second", "third"]);
    for (const [, saved] of native.developSave.mock.calls) {
      expect(saved.whiteBalance.temperature).toBe(2750);
    }
    expect(state().pasting).toBeNull();
  });

  it("drops a neighbour developed before the paste, so it is not shown with its old settings", async () => {
    state().open("photo");
    await tick(200);
    state().prefetch(["second"]);
    await tick();
    expect(state().warm.second).toBeDefined();
    state().setTemperature(2750);
    state().copySettings();
    const pasted = state().pasteSettings(["second"]);
    await tick();
    await pasted;
    expect(state().warm.second).toBeUndefined();
  });

  it("finishes a crop even if the whole-frame render is still running", async () => {
    state().open("photo");
    await tick(200);
    native.developRender.mockClear();
    state().setCropping(true);
    state().straighten(-6);
    state().setCropping(false);
    await tick();
    expect(native.developRender.mock.calls.map(([, settings]) => settings.crop.angle)).toEqual([0, -6]);
  });

  it("skips intermediate cold opens at ten steps per second and restores the edited start", async () => {
    state().open("start");
    await tick(200);
    state().setParam("exposure", 1);
    await tick();
    const edited = state().session?.frame;
    native.developState.mockClear();
    native.developRender.mockClear();
    for (let i = 1; i <= 10; i++) {
      state().open(String(i));
      await tick(100);
    }
    expect(native.developState.mock.calls).toEqual([["1"]]);
    await tick(60);
    expect(native.developState.mock.calls).toEqual([["1"], ["10"]]);
    expect(native.developRender.mock.calls.map(([path]) => path)).toEqual(["10"]);
    state().open("start");
    expect(state().session?.settings.params.exposure).toBe(1);
    expect(state().session?.frame).toBe(edited);
    expect(native.developState).toHaveBeenCalledTimes(2);
  });

  it("keeps warm JPEGs through a burst and fills in the histogram on stopping", async () => {
    state().open("a");
    await tick(200);
    state().prefetch(["b", "c", "d"]);
    await tick();
    expect(native.developFocusPoint).not.toHaveBeenCalled();
    for (const path of ["b", "c", "d", "c"]) {
      state().open(path);
      expect(state().session?.path).toBe(path);
      await tick(100);
    }
    expect(state().session?.frame).toBeNull();
    await tick(60);
    expect(state().session?.frame?.token).toBe(1);
    expect(native.developState).toHaveBeenCalledTimes(4);
  });

  it("joins a pending neighbour decode and abandons the rest of the queue", async () => {
    state().open("a");
    await tick(200);
    let resolve!: (info: DevelopState) => void;
    native.developState.mockReturnValueOnce(new Promise<DevelopState>((done) => { resolve = done; }));
    state().prefetch(["b", "c"]);
    state().open("b");
    resolve(session({}, { needsRender: true }).info);
    await tick();
    expect(state().session?.path).toBe("b");
    expect(state().session?.frame?.token).toBe(1);
    expect(native.developState.mock.calls).toEqual([["a"], ["b"]]);
    expect(native.developRender).toHaveBeenCalledTimes(2);
  });

  it("ignores an earlier render even after going back to the same RAW", async () => {
    native.developState.mockResolvedValue(session({}, { needsRender: true }).info);
    let finish!: (frame: { token: number }) => void;
    native.developRender.mockReturnValueOnce(new Promise((done) => { finish = done; }));
    state().open("a");
    await tick();
    state().open("b");
    state().open("a");
    await tick(200);
    finish({ token: 99 });
    await tick();
    expect(state().session?.frame?.token).toBe(1);
  });

  it("does not start a deferred open or a late focus render after close", async () => {
    state().open("a");
    await tick(200);
    native.developFocusPoint.mockResolvedValue([0.5, 0.5]);
    state().requestLoupe(200);
    state().open("b");
    state().open("c");
    state().close();
    await tick(300);
    expect(native.developState.mock.calls).toEqual([["a"], ["b"]]);
    expect(native.developRender).toHaveBeenCalledTimes(1);
    expect(state().session).toBeNull();
  });
});
