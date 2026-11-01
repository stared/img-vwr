import { create } from "zustand";

import type {
  Crop,
  DevelopFrame,
  DevelopParams,
  DevelopSettings,
  DevelopState,
  Overlay,
  Preset,
  RegionArg,
} from "../ipc";
import {
  ASPECT_CHOICES,
  fitted,
  isCropped,
  ratioIn,
  ratioOf,
  straightened,
  uncropped,
  withRatio,
} from "./crop";
import { api, FULL_REGION } from "../ipc";
import { PARAM_KEYS, type CaptionMode, type ParamKey } from "./developControls";
import { DETAIL_MAX_EDGE, displayedSize, frameAspect, LOUPE_MARGIN, loupeRegion } from "./developGeometry";

export * from "./developControls";
export * from "./developGeometry";

/* Rendering coalesces, never queues: at most one render in flight; changes set a dirty flag and one follow-up runs when it lands. */

export interface Session {
  path: string;
  /** What the file itself reports: size, camera white balance, stored edit. */
  info: DevelopState;
  /** Live settings — what the sliders show right now. */
  settings: DevelopSettings;
  /** Most recent rendered frame; kept while a new one computes so the viewer never flashes empty mid-drag. */
  frame: DevelopFrame | null;
  /** Full-sensor-resolution crop covering the screen while zoomed past the preview's resolution; separate from `frame` so slider drags never develop the full sensor. */
  detail: DevelopFrame | null;
  detailing: boolean;
  /** The loupe's pixels plus the region they cover — the region travels so the window can slide over them while the next render is in flight. */
  loupeFrame: { frame: DevelopFrame; region: RegionArg } | null;
  louping: boolean;
  /** The eyedropper is armed: the next click on the image sets the balance. */
  picking: boolean;
  overlay: Overlay;
  rendering: boolean;
  /** Settings changed while a render was in flight. */
  dirty: boolean;
  error: string | null;
}

/** An image ready to show: a neighbour developed ahead, or one already viewed; `frame` is null for a file the viewer shows directly. */
export interface Warm {
  info: DevelopState;
  frame: DevelopFrame | null;
  /** The loupe at the sharpest point, when one was developed. */
  loupe: { at: { x: number; y: number }; frame: DevelopFrame; region: RegionArg } | null;
}

interface DevelopStore {
  session: Session | null;
  /** The preset catalog, fetched once. Empty until it arrives. */
  presets: Preset[];
  /** Show each slider's distance from its preset rather than its own value. */
  showDeviation: boolean;
  toggleDeviation: () => void;
  /** Thirds guides; not an `Overlay` — geometry drawn on top, costing no render and conflicting with nothing. */
  gridlines: boolean;
  toggleGridlines: () => void;
  /** Where the loupe points, in cropped-image coordinates; null means "wherever this frame is sharpest" and it is cleared on navigation. */
  loupeAt: { x: number; y: number } | null;
  aimLoupe: (at: { x: number; y: number } | null) => void;
  /** Whether the user aimed it — the measured focus point is also cached in `loupeAt`. */
  loupeAimedByUser: boolean;
  /** Loupe box side in CSS pixels — measured by the develop column, read by the canvas to size the mark. */
  loupeSide: number;
  setLoupeSide: (side: number) => void;
  /** True while the aim is dragged, so the loupe and its mark brighten together. */
  loupeAiming: boolean;
  setLoupeAiming: (aiming: boolean) => void;

  /** Folded develop-panel sections, by heading; a fact about the sitting, so it survives navigation. */
  folded: Record<string, boolean>;
  toggleFolded: (section: string) => void;

  caption: CaptionMode;
  setCaption: (mode: CaptionMode) => void;

  /** Set while `open` is awaiting a slow first decode of a raw file. */
  opening: string | null;
  open: (path: string) => Promise<void>;
  close: () => void;
  /** Warm neighbours, nearest first (a raw open is ~2 s against ~20 ms to re-render), strictly after the image on screen has its frame. */
  prefetch: (paths: string[]) => void;
  /** Neighbours developed ahead and images already viewed, by path. */
  warm: Record<string, Warm>;
  setParam: (key: ParamKey, value: number) => void;
  setTemperature: (kelvin: number) => void;
  setTint: (tint: number) => void;
  setOverlay: (overlay: Overlay) => void;
  reset: () => Promise<void>;
  /** Re-render at a new size (viewport resize). */
  requestRender: (maxEdge: number) => void;
  /** Develop `region` at up to `maxEdge` px for a 1:1 look. */
  requestDetail: (region: RegionArg, maxEdge: number) => void;
  clearDetail: () => void;
  /** Develop the loupe's region at 1:1, `edge` device pixels across. */
  requestLoupe: (edge: number) => void;
  /** Frames live in a bounded Rust cache, so a token can be evicted while its `<img>` is on screen; develop it again. */
  frameLost: () => void;
  setPicking: (picking: boolean) => void;
  /** Set the white balance from a point in the image (normalised coords). */
  pickWhiteBalanceAt: (x: number, y: number) => Promise<void>;
  /** Sets every tone and colour slider to a preset, leaving the white balance alone. */
  applyPreset: (id: string) => void;

  /** Copied settings awaiting paste — tone and colour only; white balance describes the light and never travels. */
  copied: DevelopSettings | null;
  copySettings: () => void;
  pasteSettings: () => void;

  /** Show the image as it opened; a toggle so it survives letting go of the mouse. */
  comparing: boolean;
  toggleComparing: () => void;

  /** Set exposure from the light this frame recorded. */
  autoTone: () => Promise<void>;

  /** Crop-drawing mode — the same drag means "pan" otherwise; any click outside a drag leaves it. */
  cropping: boolean;
  setCropping: (cropping: boolean) => void;
  /** The crop when the tool was entered — what Escape puts back; null exactly when `cropping` is false. */
  cropWas: Crop | null;
  cancelCrop: () => void;
  setCrop: (crop: Crop) => void;
  /** Aspect choice id from `ASPECT_CHOICES`; a property of the tool, so it outlives the session. */
  cropChoice: string;
  /** Which way round that shape stands. Meaningless for 1:1, and harmless. */
  cropPortrait: boolean;
  setCropChoice: (id: string) => void;
  toggleCropOrientation: () => void;
  straighten: (angle: number) => void;
  /** Degrees the camera pointed up or turned left; the picture is turned back by as much. */
  setKeystone: (keystone: { vertical: number; horizontal: number }) => void;
  /** Straighten and keystones from the picture's own straight lines. */
  autoUpright: () => Promise<void>;
}

/* Re-exported so panels that only want "is this cropped" need not know about `./crop`. */
export { FULL_CROP, isCropped } from "./crop";

/** True when the viewer must show a developed frame rather than the file: undecodable format, or an edit applied. */
export function needsDevelopedFrame(session: Session | null): boolean {
  if (!session) return false;
  return session.info.needsRender || !isNeutral(session);
}

/** The identity edit at the camera's own balance — derived from `PARAM_KEYS` so a new slider is counted, and the crop counts too. */
export function isNeutral(session: Session): boolean {
  const { settings, info } = session;
  return (
    settings.whiteBalance.temperature === info.asShot.temperature &&
    settings.whiteBalance.tint === info.asShot.tint &&
    PARAM_KEYS.every((key) => settings.params[key] === 0) &&
    !isCropped(settings.crop)
  );
}

/** Nothing moved since the image opened — not `isNeutral`: an untouched raw opens with a look already applied. */
export function isAtOpening(session: Session): boolean {
  const { settings, info } = session;
  return (
    settings.whiteBalance.temperature === info.settings.whiteBalance.temperature &&
    settings.whiteBalance.tint === info.settings.whiteBalance.tint &&
    PARAM_KEYS.every((key) => settings.params[key] === info.settings.params[key]) &&
    (settings.look ?? "flat") === (info.settings.look ?? "flat")
  );
}

/** The preset the settings currently are, or null; matched on look and params both — "nikon" and "flat" share the identity sliders. */
export function presetOf(settings: DevelopSettings, presets: Preset[]): Preset | null {
  return (
    presets.find(
      (p) =>
        (settings.look ?? "flat") === p.id &&
        PARAM_KEYS.every((key) => p.params[key] === settings.params[key]),
    ) ?? null
  );
}

/** Which preset these slider positions are, look aside — the zero level. */
function presetOfParams(params: DevelopParams, presets: Preset[]): Preset | null {
  return presets.find((p) => PARAM_KEYS.every((key) => p.params[key] === params[key])) ?? null;
}

/** Params, basis and look travel; the white balance stays — it describes the light this frame was shot in. */
export function pastedSettings(
  target: DevelopSettings,
  copied: DevelopSettings,
): DevelopSettings {
  // On an image the look cannot apply to, the backend ignores it.
  return {
    ...target,
    params: copied.params,
    basis: copied.basis,
    look: copied.look ?? "flat",
  };
}

/** The zero level a slider measures deviation from: the stored basis, unless the params sit exactly on some preset — then that one. */
export function baselineOf(settings: DevelopSettings, presets: Preset[]): Preset | null {
  return (
    presetOfParams(settings.params, presets) ??
    presets.find((p) => p.id === settings.basis) ??
    null
  );
}

/** From a preset, the next one along; from an edited state, back to the basis the edit was built on. */
export function nextPreset(
  active: Preset | null,
  basis: Preset | null,
  presets: Preset[],
): Preset | null {
  if (presets.length === 0) return null;
  if (!active) return basis ?? presets[0] ?? null;
  const at = presets.findIndex((p) => p.id === active.id);
  return presets[at < 0 ? 0 : (at + 1) % presets.length] ?? null;
}

/** Module state, not store state: a rendering detail the UI never displays. */
let currentEdge = 1600;

/** Below what the backend holds open (OPEN_SCENES), so warming never evicts the image on screen. */
const WARM_LIMIT = 6;

/** Viewed images kept ready to show again; frames only, ~1 MB each, the backend's raws are not held for them. */
const VISITED_KEPT = 30;

/** Sharpest point per photograph and settings: measured while warming neighbours, kept for going back. */
const focusCache = new Map<string, { settings: string; at: Promise<{ x: number; y: number }> }>();

function focusOf(path: string, settings: DevelopSettings): Promise<{ x: number; y: number }> {
  const key = JSON.stringify(settings);
  const hit = focusCache.get(path);
  if (hit?.settings === key) return hit.at;
  const at = api.developFocusPoint(path, settings).then(
    ([x, y]) => ({ x, y }),
    () => ({ x: 0.5, y: 0.5 }),
  );
  focusCache.set(path, { settings: key, at });
  return at;
}

/** One place, so an image installed from the warm cache is in exactly the state a slow open produces. */
function sessionFor(path: string, info: DevelopState, frame: DevelopFrame | null): Session {
  return {
    path,
    info,
    settings: info.settings,
    frame,
    detail: null,
    detailing: false,
    loupeFrame: null,
    louping: false,
    picking: false,
    overlay: "none",
    rendering: false,
    dirty: false,
    error: null,
  };
}

export const useDevelopStore = create<DevelopStore>((set, get) => {
  /** Renders the session's current settings, coalescing; every result is checked against the live session before applying. */
  async function pump(): Promise<void> {
    const start = get().session;
    if (!start || start.rendering) return;

    set({ session: { ...start, rendering: true, dirty: false } });
    const { path, overlay } = start;
    // Cropping renders the whole frame: a crop is drawn on the photograph as shot (keystone applied), else there would be no way to grow one back.
    const live = get().cropping
      ? { ...start.settings, crop: uncropped(start.settings.crop) }
      : start.settings;
    const settings = get().comparing ? start.info.settings : live;

    const result = await api.developRender(path, settings, currentEdge, overlay, FULL_REGION).then(
      (frame) => ({ ok: true as const, frame }),
      (error: unknown) => ({ ok: false as const, error: String(error) }),
    );

    const now = get().session;
    if (!now || now.path !== path) return; // navigated away mid-render

    if (result.ok) {
      set({
        session: {
          ...now,
          frame: result.frame,
          // Both crops were developed from the previous settings; the canvas asks for them again.
          detail: null,
          loupeFrame: null,
          rendering: false,
          error: null,
        },
      });
    } else {
      set({ session: { ...now, rendering: false, error: result.error } });
    }

    if (get().session?.dirty) void pump();
  }

  /* The image already re-developed once after its pixels went missing; see `frameLost`. */
  let refetched: string | null = null;

  let wanted: string[] = [];
  let visited: string[] = [];
  let warming = false;
  /** The loupe size last asked for; neighbours' loupes are developed at it. */
  let loupeEdge: number | null = null;

  /** Keep what is on screen for going back, if it is exactly what the settings produce. */
  function remember(s: Session): void {
    const d = get();
    if (s.dirty || s.rendering || s.error !== null || s.overlay !== "none") return;
    if (d.cropping || d.comparing) return; // the frame is not the settings' own
    if (s.frame === null && needsDevelopedFrame(s)) return;
    const info =
      s.settings === s.info.settings ? s.info : { ...s.info, settings: s.settings, edited: true };
    const loupe =
      s.loupeFrame !== null && d.loupeAt !== null && !d.loupeAimedByUser
        ? { at: d.loupeAt, ...s.loupeFrame }
        : null;
    visited = [s.path, ...visited.filter((p) => p !== s.path)].slice(0, VISITED_KEPT);
    set({ warm: { ...d.warm, [s.path]: { info, frame: s.frame, loupe } } });
  }

  /** One at a time: these renders share a thread pool with the one the user is watching. */
  async function warmUp(): Promise<void> {
    if (warming) return;
    warming = true;
    try {
      for (;;) {
        const session = get().session;
        // Never ahead of the image on screen, including mid-drag; the canvas asks again after every frame.
        if (!session || session.rendering || session.dirty || session.frame === null) return;
        const path = wanted.find((p) => p !== session.path && !(p in get().warm));
        if (path === undefined) return;

        const warmed = await api.developState(path).then(
          async (info): Promise<Warm> => ({
            info,
            // A plain JPEG with no edit is shown by the webview from the file itself.
            frame: needsDevelopedFrame(sessionFor(path, info, null))
              ? await api.developRender(path, info.settings, currentEdge, "none", FULL_REGION)
              : null,
            // The scene is open now, so the sharpest point and its loupe cost only themselves.
            loupe: await warmLoupe(path, info),
          }),
          () => null,
        );
        if (warmed) set({ warm: { ...get().warm, [path]: warmed } });
        // A file with no develop plugin must not be retried on every step.
        else wanted = wanted.filter((p) => p !== path);
      }
    } finally {
      warming = false;
    }
  }

  async function warmLoupe(path: string, info: DevelopState): Promise<Warm["loupe"]> {
    const at = await focusOf(path, info.settings);
    if (loupeEdge === null) return null;
    const wide = Math.round(loupeEdge * LOUPE_MARGIN);
    const region = loupeRegion(at, displayedSize(info, info.settings.crop), wide);
    return api.developRender(path, info.settings, wide, "none", region).then(
      (frame) => ({ at, frame, region }),
      () => null,
    );
  }

  /** Sliders move immediately, pixels catch up; persisting is fire-and-forget, never blocking the drag. */
  function change(next: DevelopSettings): void {
    const session = get().session;
    if (!session) return;
    set({ session: { ...session, settings: next, dirty: true } });
    void api.developSave(session.path, next).catch(() => {
      const now = get().session;
      if (now && now.path === session.path) {
        set({ session: { ...now, error: "could not save this edit" } });
      }
    });
    void pump();
  }

  return {
    session: null,
    // Fetched once at store creation; the catalog is fixed for the session.
    presets: (() => {
      void api.developPresets().then(
        (presets) => set({ presets }),
        () => {},
      );
      return [];
    })(),
    showDeviation: false,
    toggleDeviation: () => set((s) => ({ showDeviation: !s.showDeviation })),
    gridlines: false,
    toggleGridlines: () => set((s) => ({ gridlines: !s.gridlines })),
    copied: null,
    comparing: false,
    cropping: false,
    cropWas: null,
    // "as shot" by default: the frame's own proportions are what every other frame of the shoot will match.
    cropChoice: "original",
    cropPortrait: false,
    opening: null,

    warm: {},

    open: async (path) => {
      const leaving = get().session;
      if (leaving?.path === path) return;
      if (leaving) remember(leaving);
      if (get().cropping) set({ cropping: false, cropWas: null });
      if (get().loupeAt !== null) set({ loupeAt: null, loupeAimedByUser: false });
      refetched = null;

      // Taken out of the warm cache on the way past, so a later edit is never shadowed by a stale copy.
      const warmed = get().warm[path];
      if (warmed) {
        const rest = Object.fromEntries(Object.entries(get().warm).filter(([p]) => p !== path));
        const { loupe } = warmed;
        set({
          warm: rest,
          opening: null,
          session: {
            ...sessionFor(path, warmed.info, warmed.frame),
            loupeFrame: loupe && { frame: loupe.frame, region: loupe.region },
          },
          ...(loupe && { loupeAt: loupe.at }),
        });
        // No pump: the warm frame is exactly what one would produce.
        return;
      }

      set({ opening: path, session: null });
      try {
        const info = await api.developState(path);
        // A slow open must not install itself over an image the user has navigated on from.
        if (get().opening !== path) return;
        set({ opening: null, session: sessionFor(path, info, null) });
        void pump();
      } catch (error) {
        if (get().opening !== path) return;
        set({ opening: null, session: null });
        // Not every file has a develop plugin (AVIF); the viewer shows the file directly.
        void error;
      }
    },

    prefetch: (paths) => {
      wanted = paths.slice(0, WARM_LIMIT);
      // Forget what is neither nearby nor recently viewed; a token whose pixels the backend dropped re-develops once (`frameLost`).
      const warm = get().warm;
      const near = Object.fromEntries(
        Object.entries(warm).filter(([p]) => wanted.includes(p) || visited.includes(p)),
      );
      if (Object.keys(near).length !== Object.keys(warm).length) set({ warm: near });
      void warmUp();
    },

    close: () => set({ session: null, opening: null }),

    setParam: (key, value) => {
      const session = get().session;
      if (!session) return;
      change({
        ...session.settings,
        params: { ...session.settings.params, [key]: value },
      });
    },

    setTemperature: (kelvin) => {
      const session = get().session;
      if (!session) return;
      change({
        ...session.settings,
        whiteBalance: { ...session.settings.whiteBalance, temperature: kelvin },
      });
    },

    setTint: (tint) => {
      const session = get().session;
      if (!session) return;
      change({
        ...session.settings,
        whiteBalance: { ...session.settings.whiteBalance, tint },
      });
    },

    setOverlay: (overlay) => {
      const session = get().session;
      if (!session) return;
      set({ session: { ...session, overlay, dirty: true } });
      void pump();
    },

    reset: async () => {
      const session = get().session;
      if (!session) return;
      const info = await api.developReset(session.path);
      const now = get().session;
      if (!now || now.path !== session.path) return;
      set({
        session: { ...now, info, settings: info.settings, dirty: true },
      });
      void pump();
    },

    requestDetail: (region, maxEdge) => {
      const session = get().session;
      if (!session || session.detailing) return;
      const { path, settings, overlay } = session;
      set({ session: { ...session, detailing: true } });
      void api.developRender(path, settings, Math.min(maxEdge, DETAIL_MAX_EDGE), overlay, region).then(
        (detail) => {
          const now = get().session;
          // Only install it if it still describes the image on screen under the settings that produced it.
          if (!now || now.path !== path || now.settings !== settings) {
            if (now) set({ session: { ...now, detailing: false } });
            return;
          }
          set({ session: { ...now, detail, detailing: false } });
        },
        () => {
          const now = get().session;
          if (now) set({ session: { ...now, detailing: false } });
        },
      );
    },

    setPicking: (picking) => {
      const session = get().session;
      if (!session) return;
      set({ session: { ...session, picking } });
    },

    pickWhiteBalanceAt: async (x, y) => {
      const session = get().session;
      if (!session) return;
      // The point is in crop coordinates; the backend maps it back onto the sensor.
      const balance = await api.developPickWhiteBalance(session.path, x, y, session.settings);
      const now = get().session;
      if (!now || now.path !== session.path) return;
      // Disarm on use: the eyedropper is a single action, not a mode.
      set({ session: { ...now, picking: false } });
      change({ ...now.settings, whiteBalance: balance });
    },

    copySettings: () => {
      const session = get().session;
      if (session) set({ copied: session.settings });
    },

    pasteSettings: () => {
      const { session, copied } = get();
      if (!session || !copied) return;
      change(pastedSettings(session.settings, copied));
    },

    toggleComparing: () => {
      const session = get().session;
      if (!session) return;
      set({ comparing: !get().comparing });
      void pump();
    },

    autoTone: async () => {
      const session = get().session;
      if (!session) return;
      const exposure = await api.developAutoExposure(session.path, session.settings);
      const now = get().session;
      if (!now || now.path !== session.path) return;
      change({ ...now.settings, params: { ...now.settings.params, exposure } });
    },

    setCropping: (cropping) => {
      // Leaving by any route keeps what is on screen; only Escape (cancelCrop) restores cropWas.
      set({ cropping, cropWas: cropping ? (get().session?.settings.crop ?? null) : null });
      // Entering shows the whole frame and leaving shows the crop again — both directions need a render.
      void pump();
    },

    cancelCrop: () => {
      const { cropping, cropWas, session } = get();
      if (!cropping) return;
      if (cropWas !== null && session !== null) {
        change({ ...session.settings, crop: cropWas });
      }
      set({ cropping: false, cropWas: null });
      void pump();
    },

    // Every route to a crop lands here and is fitted first — a crop outside the frame renders as a smeared border.
    setCrop: (crop) => {
      const session = get().session;
      if (!session) return;
      change({ ...session.settings, crop: fitted(crop, frameAspect(session.info)) });
    },

    setCropChoice: (id) => {
      set({ cropChoice: id });
      const session = get().session;
      const choice = ASPECT_CHOICES.find((c) => c.id === id);
      if (!session || !choice) return;
      const aspect = frameAspect(session.info);
      // Applied at once, not only to the next drag.
      const ratio = ratioOf(choice, aspect, get().cropPortrait);
      change({ ...session.settings, crop: withRatio(session.settings.crop, ratio, aspect) });
    },

    toggleCropOrientation: () => {
      const portrait = !get().cropPortrait;
      set({ cropPortrait: portrait });
      const session = get().session;
      const choice = ASPECT_CHOICES.find((c) => c.id === get().cropChoice);
      if (!session) return;
      const aspect = frameAspect(session.info);
      const crop = session.settings.crop;
      // A free crop still turns: it stands the shape it has on end rather than doing nothing.
      const ratio = choice ? ratioOf(choice, aspect, portrait) : null;
      change({
        ...session.settings,
        crop: withRatio(crop, ratio ?? 1 / ratioIn(crop, aspect), aspect),
      });
    },

    straighten: (angle) => {
      const session = get().session;
      if (!session) return;
      change({
        ...session.settings,
        crop: straightened(session.settings.crop, angle, frameAspect(session.info)),
      });
    },

    setKeystone: (keystone) => {
      const session = get().session;
      if (!session) return;
      change({ ...session.settings, crop: { ...session.settings.crop, ...keystone } });
    },

    autoUpright: async () => {
      const session = get().session;
      if (!session) return;
      const found = await api.developAutoUpright(session.path, session.settings);
      const now = get().session;
      if (!now || now.path !== session.path) return;
      const crop = { ...now.settings.crop, vertical: found.vertical, horizontal: found.horizontal };
      change({ ...now.settings, crop: straightened(crop, found.angle, frameAspect(now.info)) });
    },

    applyPreset: (id) => {
      const session = get().session;
      const preset = get().presets.find((p) => p.id === id);
      if (!session || !preset) return;
      // White balance is deliberately untouched; the basis and look move with the preset.
      change({
        ...session.settings,
        params: preset.params,
        basis: preset.id,
        look: preset.id,
      });
    },

    clearDetail: () => {
      const session = get().session;
      if (!session || session.detail === null) return;
      set({ session: { ...session, detail: null } });
    },

    loupeAt: null,
    loupeAimedByUser: false,
    loupeSide: 240,
    loupeAiming: false,

    setLoupeSide: (side) => set({ loupeSide: side }),
    setLoupeAiming: (aiming) => set({ loupeAiming: aiming }),

    folded: {},
    toggleFolded: (section) =>
      set((s) => ({ folded: { ...s.folded, [section]: !s.folded[section] } })),

    aimLoupe: (at) => set({ loupeAt: at, loupeAimedByUser: at !== null }),

    caption: "briefly",
    setCaption: (caption) => set({ caption }),

    requestLoupe: (edge) => {
      loupeEdge = edge;
      const session = get().session;
      if (!session || session.louping) return;
      const { path, settings, overlay } = session;
      const image = displayedSize(session.info, settings.crop);
      set({ session: { ...session, louping: true } });

      // The default aim (sharpest region) is a fact about the photograph, measured once — usually already, while it was a neighbour.
      const aim =
        get().loupeAt !== null
          ? Promise.resolve(get().loupeAt as { x: number; y: number })
          : focusOf(path, settings);

      void aim
        .then(async (at) => {
          // Wider than the window, so the next small movement costs nothing.
          const wide = Math.round(edge * LOUPE_MARGIN);
          const region = loupeRegion(at, image, wide);
          const frame = await api.developRender(path, settings, wide, overlay, region);
          return { at, frame, region };
        })
        .then(
          ({ at, frame, region }) => {
            const now = get().session;
            // Only install it if it still describes the image on screen under the settings that produced it.
            if (!now || now.path !== path || now.settings !== settings) {
              if (now) set({ session: { ...now, louping: false } });
              return;
            }
            // Cache the measured point so the next render does not measure again.
            if (get().loupeAt === null) set({ loupeAt: at });
            set({ session: { ...now, loupeFrame: { frame, region }, louping: false } });
          },
          () => {
            const now = get().session;
            if (now) set({ session: { ...now, louping: false } });
          },
        );
    },

    // Once per photograph: a second failure is a broken pipeline, not a lost frame.
    frameLost: () => {
      const session = get().session;
      if (!session || session.frame === null || refetched === session.path) return;
      refetched = session.path;
      set({ session: { ...session, frame: null, dirty: true } });
      void pump();
    },

    requestRender: (maxEdge) => {
      if (maxEdge === currentEdge) return;
      currentEdge = maxEdge;
      // Warm frames were developed for the old viewport size; dropping them re-warms at this one.
      if (Object.keys(get().warm).length > 0) set({ warm: {} });
      const session = get().session;
      if (!session) return;
      set({ session: { ...session, dirty: true } });
      void pump();
    },
  };
});
