import { CAPTION_CYCLE, useDevelopStore, type CaptionMode } from "./develop";
import { getSort } from "../registry/sorts";
import { getView } from "../registry/views";
import { defaultQuery, type Filter, type Query, type Sort } from "./query";
import type { StackLead } from "./stacks";
import {
  useAppStore,
  type GalleryLayout,
  type Scope,
} from "./store";

/* Saves the setup (scope, layout, filters), never contents or selection; transient state falls back to defaults on restore. */

const KEY = "imgvwr.session.v1";

interface SavedSession {
  scope: Scope | null;
  galleryLayout: GalleryLayout;
  query: Query;
  stacking: boolean;
  stackLead: StackLead;
  gridColumns: number;
  inspectorVisible: boolean;
  sidebarVisible: boolean;
  filmstripVisible: boolean;
  activePanelId: string;
  panelFolds: Record<string, boolean>;
  panelOrder: string[];
  pinnedPanels: string[];
  recentFolders: string[];
  pinnedFolders: string[];
  sidebarWidth: number;
  rightbarWidth: number;
  develop: {
    folded: Record<string, boolean>;
    caption: CaptionMode;
    showDeviation: boolean;
    gridlines: boolean;
  };
}

function snapshot(): SavedSession {
  const s = useAppStore.getState();
  const d = useDevelopStore.getState();
  return {
    scope: s.scope,
    galleryLayout: s.galleryLayout,
    // A parameterized sort (e.g. closest-to) reads a run that died with the window; restoring it would sort by nothing.
    query: getSort(s.query.sort.key)?.param ? { ...s.query, sort: defaultQuery.sort } : s.query,
    stacking: s.stacking,
    stackLead: s.stackLead,
    gridColumns: s.gridColumns,
    inspectorVisible: s.inspectorVisible,
    sidebarVisible: s.sidebarVisible,
    filmstripVisible: s.filmstripVisible,
    activePanelId: s.activePanelId,
    panelFolds: s.panelFolds,
    panelOrder: s.panelOrder,
    pinnedPanels: s.pinnedPanels,
    recentFolders: s.recentFolders,
    pinnedFolders: s.pinnedFolders,
    sidebarWidth: s.sidebarWidth,
    rightbarWidth: s.rightbarWidth,
    develop: {
      folded: d.folded,
      caption: d.caption,
      showDeviation: d.showDeviation,
      gridlines: d.gridlines,
    },
  };
}

/* The stored JSON is last launch's word: each guard admits values only in this build's terms; failures keep defaults, never crash. */

const isString = (v: unknown): v is string => typeof v === "string";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const oneOf = <T extends string>(v: unknown, all: readonly T[]): v is T =>
  isString(v) && (all as readonly string[]).includes(v);

function readScope(v: unknown): Scope | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (o.kind === "folder" && isString(o.path) && isBool(o.recursive)) {
    return { kind: "folder", path: o.path, recursive: o.recursive };
  }
  if (
    o.kind === "source" &&
    isString(o.sourceId) &&
    isString(o.arg) &&
    isString(o.label)
  ) {
    return { kind: "source", sourceId: o.sourceId, arg: o.arg, label: o.label };
  }
  return null;
}

function readFilter(v: unknown): Filter | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (o.kind === "format" && Array.isArray(o.formats) && o.formats.every(isString)) {
    return { kind: "format", formats: o.formats };
  }
  if (o.kind === "name" && isString(o.substring)) {
    return { kind: "name", substring: o.substring };
  }
  if (o.kind === "select" && isString(o.field)) {
    const negate = o.negate === true;
    if (o.values === "any") return { kind: "select", field: o.field, values: "any", negate };
    if (Array.isArray(o.values) && o.values.every(isString)) {
      return { kind: "select", field: o.field, values: o.values, negate };
    }
    // Sessions saved before clauses held several values.
    if (isString(o.value)) return { kind: "select", field: o.field, values: [o.value], negate };
  }
  if (
    o.kind === "range" &&
    isString(o.field) &&
    isNum(o.from) &&
    isNum(o.to) &&
    isString(o.label)
  ) {
    // Labels saved before the operator left them start with it.
    const label = o.label.replace(/^[≤=≥] /, "");
    return { kind: "range", field: o.field, from: o.from, to: o.to, label };
  }
  return null;
}

function readQuery(v: unknown): Query {
  if (typeof v !== "object" || v === null) return defaultQuery;
  const o = v as Record<string, unknown>;
  const sortRaw = o.sort as Record<string, unknown> | undefined;
  const sort: Sort =
    sortRaw && isString(sortRaw.key) && oneOf(sortRaw.dir, ["asc", "desc"] as const)
      ? { key: sortRaw.key, dir: sortRaw.dir }
      : defaultQuery.sort;
  const filters = Array.isArray(o.filters)
    ? o.filters.map(readFilter).filter((f): f is Filter => f !== null)
    : [];
  return { filters, sort };
}

/** Returns whether a scope was reopened, so the caller knows the start folder is spoken for. */
export function restoreSession(): boolean {
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return false;
  }
  if (raw === null) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (typeof parsed !== "object" || parsed === null) return false;
  const o = parsed as Record<string, unknown>;

  const app = useAppStore.getState();
  useAppStore.setState({
    galleryLayout: isString(o.galleryLayout) && getView(o.galleryLayout) !== undefined ? o.galleryLayout : app.galleryLayout,
    query: readQuery(o.query),
    stacking: isBool(o.stacking) ? o.stacking : app.stacking,
    stackLead: oneOf(o.stackLead, ["jpg", "raw"] as const) ? o.stackLead : app.stackLead,
    gridColumns: isNum(o.gridColumns) ? o.gridColumns : app.gridColumns,
    inspectorVisible: isBool(o.inspectorVisible) ? o.inspectorVisible : app.inspectorVisible,
    filmstripVisible: isBool(o.filmstripVisible) ? o.filmstripVisible : app.filmstripVisible,
    sidebarVisible: isBool(o.sidebarVisible) ? o.sidebarVisible : app.sidebarVisible,
    activePanelId: isString(o.activePanelId) ? o.activePanelId : app.activePanelId,
    panelFolds:
      typeof o.panelFolds === "object" && o.panelFolds !== null
        ? Object.fromEntries(
            Object.entries(o.panelFolds as Record<string, unknown>).filter(
              (pair): pair is [string, boolean] => isBool(pair[1]),
            ),
          )
        : app.panelFolds,
    pinnedPanels:
      Array.isArray(o.pinnedPanels) && o.pinnedPanels.every(isString)
        ? [...new Set(o.pinnedPanels)]
        : app.pinnedPanels,
    recentFolders:
      Array.isArray(o.recentFolders) && o.recentFolders.every(isString)
        ? o.recentFolders
        : app.recentFolders,
    pinnedFolders:
      Array.isArray(o.pinnedFolders) && o.pinnedFolders.every(isString)
        ? [...new Set(o.pinnedFolders)]
        : app.pinnedFolders,
    panelOrder:
      Array.isArray(o.panelOrder) && o.panelOrder.every(isString)
        ? o.panelOrder
        : app.panelOrder,
    sidebarWidth: isNum(o.sidebarWidth) ? o.sidebarWidth : app.sidebarWidth,
    rightbarWidth: isNum(o.rightbarWidth) ? o.rightbarWidth : app.rightbarWidth,
  });

  const dev = (typeof o.develop === "object" && o.develop !== null
    ? o.develop
    : {}) as Record<string, unknown>;
  const d = useDevelopStore.getState();
  useDevelopStore.setState({
    folded:
      typeof dev.folded === "object" && dev.folded !== null
        ? Object.fromEntries(
            Object.entries(dev.folded as Record<string, unknown>).filter(
              (pair): pair is [string, boolean] => isBool(pair[1]),
            ),
          )
        : d.folded,
    caption: oneOf(dev.caption, CAPTION_CYCLE) ? dev.caption : d.caption,
    showDeviation: isBool(dev.showDeviation) ? dev.showDeviation : d.showDeviation,
    gridlines: isBool(dev.gridlines) ? dev.gridlines : d.gridlines,
  });

  const scope = readScope(o.scope);
  if (scope === null) return false;
  if (scope.kind === "folder") {
    void useAppStore.getState().openFolder(scope.path, scope.recursive);
  } else {
    void useAppStore.getState().openSource(scope.sourceId, scope.arg);
  }
  return true;
}

/** Debounced (the stores change on every streamed thumbnail); flushed on pagehide so the last change survives quitting. */
export function startSessionPersistence(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let written: string | null = null;
  const write = () => {
    const next = JSON.stringify(snapshot());
    if (next === written) return;
    written = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // A full or unavailable store loses persistence, not the session.
    }
  };
  const schedule = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(write, 400);
  };
  const unsubscribers = [
    useAppStore.subscribe(schedule),
    useDevelopStore.subscribe(schedule),
  ];
  window.addEventListener("pagehide", write);
  return () => {
    if (timer !== null) clearTimeout(timer);
    for (const unsubscribe of unsubscribers) unsubscribe();
    window.removeEventListener("pagehide", write);
  };
}
