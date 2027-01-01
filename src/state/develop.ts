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
  WhiteBalance,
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

export interface Copied {
  settings: DevelopSettings;
  info: DevelopState;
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
  /** The webview can still try a file when the native developer cannot open it. */
  directPath: string | null;
  open: (path: string) => void;
  /** Pause speculative work and detail requests while the selection is moving. */
  navigating: boolean;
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
  /** Set the white balance from the whole picture. */
  autoWhiteBalance: () => Promise<void>;
  /** Back to the camera's own reading. */
  asShotWhiteBalance: () => void;
  /** Sets every tone and colour slider to a preset, leaving the white balance alone. */
  applyPreset: (id: string) => void;

  /** Copied settings awaiting paste, with the file they came from: its pixels decide what can travel. */
  copied: Copied | null;
  copySettings: () => void;
  /** Applies them to every path; the open photograph moves at once, the rest are saved behind it. */
  pasteSettings: (paths: string[]) => Promise<void>;
  /** Photographs a paste is still working through. */
  pasting: { done: number; total: number } | null;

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
    sameBalance(settings.whiteBalance, info.asShot) &&
    PARAM_KEYS.every((key) => settings.params[key] === 0) &&
    !isCropped(settings.crop)
  );
}

/** Nothing moved since the image opened — not `isNeutral`: an untouched raw opens with a look already applied. */
export function isAtOpening(session: Session): boolean {
  const { settings, info } = session;
  return (
    sameBalance(settings.whiteBalance, info.settings.whiteBalance) &&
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

export function sameBalance(a: WhiteBalance, b: WhiteBalance): boolean {
  return a.temperature === b.temperature && a.tint === b.tint;
}

/**
 * Sliders always travel. Look and white balance only between files of one kind: a kelvin on a finished
 * JPEG is not a kelvin on a raw. A balance left as shot is not a setting, so the target keeps its own.
 */
export function pastedSettings(
  target: DevelopSettings,
  rendering: DevelopState["rendering"],
  { settings, info }: Copied,
): DevelopSettings {
  if (rendering !== info.rendering) return { ...target, params: settings.params };
  return {
    ...target,
    params: settings.params,
    basis: settings.basis,
    look: settings.look ?? "flat",
    whiteBalance: sameBalance(settings.whiteBalance, info.asShot)
      ? target.whiteBalance
      : settings.whiteBalance,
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

// Longer than the 100 ms between clicks at ten photos per second.
const NAVIGATION_IDLE_MS = 150;

/** Viewed images kept ready to show again; frames only, ~1 MB each, the backend's raws are not held for them. */
const VISITED_KEPT = 30;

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
  // A path alone cannot distinguish A → B → A when an old render finishes late.
  let visit = 0;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  /** Renders the session's current settings, coalescing; every result is checked against the live session before applying. */
  async function pump(): Promise<void> {
    const ticket = visit;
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
    if (!now || ticket !== visit) return;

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

  /** Keep what is on screen for going back, if it is exactly what the settings produce. */
  function remember(s: Session): void {
    const d = get();
    if (s.dirty || s.error !== null || s.overlay !== "none") return;
    if (d.cropping || d.comparing) return; // the frame is not the settings' own
    if ((s.rendering || !s.frame) && needsDevelopedFrame(s)) return;
    const info =
      s.settings === s.info.settings ? s.info : { ...s.info, settings: s.settings, edited: true };
    const loupe =
      s.loupeFrame !== null && d.loupeAt !== null && !d.loupeAimedByUser
        ? { at: d.loupeAt, ...s.loupeFrame }
        : null;
    visited = [s.path, ...visited.filter((p) => p !== s.path)];
    const expired = visited.length > VISITED_KEPT ? visited.pop() : undefined;
    const warm = expired
      ? Object.fromEntries(Object.entries(d.warm).filter(([p]) => p !== expired))
      : { ...d.warm };
    warm[s.path] = { info, frame: s.rendering ? null : s.frame, loupe };
    set({ warm });
  }

  // Selection can catch up with prefetch. Share that decode instead of opening the file twice.
  const loading = new Map<string, Promise<Warm>>();
  function prepare(path: string): Promise<Warm> {
    const pending = loading.get(path);
    if (pending) return pending;
    const task = api.developState(path).then(async (info): Promise<Warm> => {
      // Foreground rendering uses pump so controls are available as soon as the file opens.
      const preload = get().opening !== path && wanted.includes(path);
      let frame = null;
      if (preload && needsDevelopedFrame(sessionFor(path, info, null))) {
        const edge = currentEdge;
        const preview = await api.developRender(path, info.settings, edge, "none", FULL_REGION)
          .catch(() => null);
        if (edge === currentEdge) frame = preview;
      }
      return { info, frame, loupe: null };
    }).finally(() => loading.delete(path));
    loading.set(path, task);
    return task;
  }

  async function warmUp(): Promise<void> {
    if (warming) return;
    warming = true;
    try {
      while (wanted.length) {
        const { session, warm, navigating } = get();
        if (navigating || !session || session.rendering || session.dirty) return;
        const path = wanted.find((p) => p !== session.path && !warm[p]);
        if (!path) return;
        try {
          const ready = await prepare(path);
          if (wanted.includes(path) && get().session?.path !== path && !get().warm[path]) {
            set({ warm: { ...get().warm, [path]: ready } });
          }
        } catch {
          wanted = wanted.filter((p) => p !== path);
        }
      }
    } finally {
      warming = false;
    }
  }

  function install(path: string, ready: Warm) {
    const { info, frame, loupe } = ready;
    set({
      opening: null,
      session: {
        ...sessionFor(path, info, frame),
        loupeFrame: loupe && { frame: loupe.frame, region: loupe.region },
      },
      loupeAt: loupe?.at ?? null,
    });
    // Neutral JPEGs display directly. Their histogram can wait until navigation settles.
    if (!frame && (!get().navigating || needsDevelopedFrame(get().session))) void pump();
  }

  async function loadSelected(path: string, ticket: number) {
    try {
      const ready = await prepare(path);
      if (ticket === visit) install(path, ready);
    } catch {
      // Unsupported files (e.g. AVIF) are displayed directly by the webview.
      if (ticket === visit) set({ opening: null, directPath: path });
    }
  }

  /** Sliders move immediately, pixels catch up; persisting is fire-and-forget, never blocking the drag. */
  function change(next: DevelopSettings, render = true): void {
    const session = get().session;
    if (!session) return;
    set({ session: { ...session, settings: next, dirty: session.dirty || render } });
    void api.developSave(session.path, next).catch(() => {
      const now = get().session;
      if (now && now.path === session.path) {
        set({ session: { ...now, error: "could not save this edit" } });
      }
    });
    if (render) void pump();
  }

  // While cropping, the canvas turns one uncropped preview. Only perspective
  // corrections change its pixels. Keep saving the live crop for the filmstrip.
  function changeCrop(session: Session, crop: Crop): void {
    const prev = session.settings.crop;
    const render = !get().cropping || prev.vertical !== crop.vertical ||
      prev.horizontal !== crop.horizontal || prev.focal !== crop.focal;
    change({ ...session.settings, crop }, render);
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
    directPath: null,
    warm: {},

    navigating: false,
    open: (path) => {
      const { session, opening, navigating } = get();
      if (session?.path === path || opening === path) return;
      const ticket = ++visit;
      if (session) remember(session);
      wanted = [];
      refetched = null;
      clearTimeout(idleTimer);
      const { [path]: ready, ...rest } = get().warm;
      set({
        navigating: true,
        warm: rest,
        session: null,
        opening: path,
        directPath: null,
        cropping: false,
        cropWas: null,
        loupeAt: null,
        loupeAimedByUser: false,
      });

      // The first step starts immediately. During a burst only the final cold step runs.
      const defer = navigating && !ready && !loading.has(path);
      if (ready) install(path, ready);
      else if (!defer) void loadSelected(path, ticket);
      idleTimer = setTimeout(() => {
        if (ticket !== visit) return;
        set({ navigating: false });
        if (defer) void loadSelected(path, ticket);
        const current = get().session;
        if (current && !current.frame && !current.error && !current.rendering) void pump();
      }, NAVIGATION_IDLE_MS);
    },

    prefetch: (paths) => {
      if (get().navigating) return;
      wanted = paths;
      const warm = get().warm;
      const near = Object.fromEntries(
        Object.entries(warm).filter(([p]) => wanted.includes(p) || visited.includes(p)),
      );
      if (Object.keys(near).length !== Object.keys(warm).length) set({ warm: near });
      void warmUp();
    },

    close: () => {
      ++visit;
      clearTimeout(idleTimer);
      wanted = [];
      const session = get().session;
      if (session) remember(session);
      set({ session: null, opening: null, directPath: null, navigating: false });
    },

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
      const ticket = visit;
      const session = get().session;
      if (!session || session.detailing) return;
      const { path, settings, overlay } = session;
      set({ session: { ...session, detailing: true } });
      void api.developRender(path, settings, Math.min(maxEdge, DETAIL_MAX_EDGE), overlay, region).then(
        (detail) => {
          const now = get().session;
          // Only install it if it still describes the image on screen under the settings that produced it.
          if (ticket !== visit) return;
          if (!now || now.path !== path || now.settings !== settings || now.overlay !== overlay) {
            if (now) set({ session: { ...now, detailing: false } });
            return;
          }
          set({ session: { ...now, detail, detailing: false } });
        },
        () => {
          const now = get().session;
          if (now && ticket === visit) set({ session: { ...now, detailing: false } });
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
      if (session) set({ copied: { settings: session.settings, info: session.info } });
    },

    pasting: null,
    pasteSettings: async (paths) => {
      const { copied, pasting } = get();
      if (!copied || pasting) return;
      const pasteLive = (path: string): boolean => {
        const now = get().session;
        if (now?.path !== path) return false;
        change(pastedSettings(now.settings, now.info.rendering, copied));
        return true;
      };
      const rest = paths.filter((path) => !pasteLive(path));
      if (rest.length === 0) return;
      let failed = 0;
      set({ pasting: { done: 0, total: rest.length } });
      // One at a time: each may decode a raw, and the photograph on screen comes first.
      for (const [i, path] of rest.entries()) {
        try {
          if (!pasteLive(path)) {
            const info = await api.developState(path);
            await api.developSave(path, pastedSettings(info.settings, info.rendering, copied));
            // An open begun before the save holds the old settings: let it land, then correct it.
            await loading.get(path)?.catch(() => {});
            const warm = { ...get().warm };
            Reflect.deleteProperty(warm, path);
            set({ warm });
            pasteLive(path);
          }
        } catch {
          failed += 1;
        }
        set({ pasting: { done: i + 1, total: rest.length } });
      }
      const now = get().session;
      set({
        pasting: null,
        ...(failed > 0 && now
          ? { session: { ...now, error: `could not paste onto ${failed} of ${paths.length} photographs` } }
          : {}),
      });
    },

    autoWhiteBalance: async () => {
      const session = get().session;
      if (!session) return;
      const balance = await api.developAutoWhiteBalance(session.path);
      const now = get().session;
      if (!now || now.path !== session.path) return;
      change({ ...now.settings, whiteBalance: balance });
    },

    asShotWhiteBalance: () => {
      const session = get().session;
      if (session) change({ ...session.settings, whiteBalance: session.info.asShot });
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
      const { session } = get();
      if (!session || cropping === get().cropping) return;
      // Mark the transition dirty even if the previous preview is still in flight.
      set({
        cropping,
        cropWas: cropping ? session.settings.crop : null,
        session: { ...session, dirty: true, detail: null, loupeFrame: null },
      });
      void pump();
    },

    cancelCrop: () => {
      const { cropping, cropWas, session } = get();
      if (!cropping || !session || !cropWas) return;
      set({ cropping: false, cropWas: null });
      change({ ...session.settings, crop: cropWas });
    },

    // Every route to a crop lands here and is fitted first — a crop outside the frame renders as a smeared border.
    setCrop: (crop) => {
      const session = get().session;
      if (!session) return;
      changeCrop(session, fitted(crop, frameAspect(session.info)));
    },

    setCropChoice: (id) => {
      set({ cropChoice: id });
      const session = get().session;
      const choice = ASPECT_CHOICES.find((c) => c.id === id);
      if (!session || !choice) return;
      const aspect = frameAspect(session.info);
      // Applied at once, not only to the next drag.
      const ratio = ratioOf(choice, aspect, get().cropPortrait);
      changeCrop(session, withRatio(session.settings.crop, ratio, aspect));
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
      changeCrop(session, withRatio(crop, ratio ?? 1 / ratioIn(crop, aspect), aspect));
    },

    straighten: (angle) => {
      const session = get().session;
      if (!session) return;
      changeCrop(session, straightened(session.settings.crop, angle, frameAspect(session.info)));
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
      const ticket = visit;
      const session = get().session;
      if (!session || session.louping) return;
      const { path, settings, overlay } = session;
      const image = displayedSize(session.info, settings.crop);
      set({ session: { ...session, louping: true } });

      const point = get().loupeAt;
      const aim = point
        ? Promise.resolve(point)
        : api.developFocusPoint(path, settings).then(
            ([x, y]) => ({ x, y }),
            () => ({ x: 0.5, y: 0.5 }),
          );

      void aim
        .then(async (at) => {
          if (ticket !== visit) return null;
          // Wider than the window, so the next small movement costs nothing.
          const wide = Math.round(edge * LOUPE_MARGIN);
          const region = loupeRegion(at, image, wide);
          const frame = await api.developRender(path, settings, wide, overlay, region);
          return { at, frame, region };
        })
        .then(
          (result) => {
            if (!result || ticket !== visit) return;
            const { at, frame, region } = result;
            const now = get().session;
            // Only install it if it still describes the image on screen under the settings that produced it.
            if (!now || now.path !== path || now.settings !== settings || now.overlay !== overlay) {
              if (now) set({ session: { ...now, louping: false } });
              return;
            }
            // Cache the measured point so the next render does not measure again.
            if (get().loupeAt === null) set({ loupeAt: at });
            set({ session: { ...now, loupeFrame: { frame, region }, louping: false } });
          },
          () => {
            const now = get().session;
            if (now && ticket === visit) set({ session: { ...now, louping: false } });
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
      wanted = [];
      // Warm frames were developed for the old viewport size; dropping them re-warms at this one.
      if (Object.keys(get().warm).length > 0) set({ warm: {} });
      const session = get().session;
      if (!session) return;
      set({ session: { ...session, dirty: true } });
      void pump();
    },
  };
});
