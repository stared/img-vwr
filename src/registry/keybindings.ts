import { isMac } from "../platform";

/**
 * Keybinding layer: chord string → command id, resolved by one global
 * keydown handler. "mod" is ⌘ on macOS (mapped to metaKey) — a future
 * user/plugin keymap merges over `defaultKeybindings`.
 *
 * A chord may be bound more than once. The handler tries each binding in
 * order and runs the first whose command is applicable, so one key can mean
 * different things in different contexts — Escape leaves the viewer when
 * there is a viewer to leave, and otherwise clears the selection. This is
 * why the table is a list rather than a map: a map could hold only one
 * meaning per key, and layering a plugin keymap over it would silently
 * discard the built-in fallbacks.
 */

export interface Chord {
  key: string;
  mod: boolean;
  shift: boolean;
  alt: boolean;
}

/** Parse "mod+shift+k" → structured chord. Key names follow KeyboardEvent.key, lowercased. */
export function parseChord(spec: string): Chord {
  const parts = spec.toLowerCase().split("+");
  // A trailing "+" (e.g. "+" or "mod++") means the key itself is "+".
  const key = spec.endsWith("+") ? "+" : (parts[parts.length - 1] ?? "");
  return {
    key,
    mod: parts.includes("mod"),
    shift: parts.includes("shift"),
    alt: parts.includes("alt"),
  };
}

export function eventMatchesChord(e: KeyboardEvent, chord: Chord): boolean {
  return (
    e.key.toLowerCase() === chord.key &&
    (e.metaKey || e.ctrlKey) === chord.mod &&
    (e.shiftKey === chord.shift || chord.key === "+") &&
    e.altKey === chord.alt
  );
}

/** One chord bound to one command; order decides which wins. */
export type Keybinding = readonly [chord: string, commandId: string];

export const defaultKeybindings: Keybinding[] = [
  ["mod+k", "palette.open"],
  ["mod+p", "palette.open"],
  ["mod+o", "folder.open"],
  ["mod+b", "sidebar.toggle"],
  ["mod+i", "inspector.toggle"],
  ["f", "filter.find"],
  ["mod+f", "filter.find"],
  ["mod+a", "selection.all"],
  // Copy means the files themselves; with text selected in the window the
  // command declines and the chord falls through to the ordinary text copy.
  ["mod+c", "image.copy"],
  // As in the Finder: deleting takes a modifier, and never a bare key — the
  // gallery's bare keys rate photographs, and one slip away from a rating
  // should not be a file in the Trash.
  ["mod+backspace", "image.trash"],
  ["arrowright", "image.next"],
  ["arrowleft", "image.prev"],
  // A visual row where the view has rows; strip views fall through to ±1.
  ["arrowdown", "image.below"],
  ["arrowup", "image.above"],
  ["arrowdown", "image.next"],
  ["arrowup", "image.prev"],
  // The arrows one level up: step by scene instead of by photograph.
  // Inapplicable (scenes off) they fall through and the chord does nothing.
  ["mod+arrowright", "scene.next"],
  ["mod+arrowleft", "scene.prev"],
  // Lightroom's view letters; T tags and digits rate, so timeline and map
  // take shift.
  ["g", "view.grid"],
  ["m", "view.mosaic"],
  ["s", "view.scenes"],
  ["d", "view.darkroom"],
  ["shift+t", "view.timeline"],
  ["shift+m", "view.map"],
  ["e", "viewer.open"],
  // Mid-crop, the keys mean what Lightroom taught: Enter keeps the crop,
  // Escape puts back the one the tool found. Otherwise they fall through.
  ["enter", "develop.cropDone"],
  ["escape", "develop.cropCancel"],
  ["enter", "viewer.open"],
  // Lightroom's chord, and the one every photographer's hands already know.
  ["mod+shift+e", "develop.export"],
  ["mod+shift+c", "develop.copy"],
  ["mod+shift+v", "develop.paste"],
  // The photographer's habit: one key, held or tapped, to see what you had.
  ["\\", "develop.compare"],
  ["escape", "viewer.close"],
  // Falls through when there is no viewer to close.
  ["escape", "selection.clear"],
  ["=", "viewer.zoomIn"],
  ["+", "viewer.zoomIn"],
  ["-", "viewer.zoomOut"],
  // Zoom presets follow Preview.app; bare digits rate (Lightroom-style).
  ["mod+0", "viewer.zoomFit"],
  ["mod+1", "viewer.zoomActual"],
  ["shift+?", "help.shortcuts"],
];

/** A feature's own chords, appended after the built-ins so their fallbacks keep priority. */
export function registerKeybindings(bindings: readonly Keybinding[]): void {
  defaultKeybindings.push(...bindings);
}

/**
 * Every command bound to this event, in table order. The caller runs the
 * first one that is applicable — resolving context is the command registry's
 * job (`when`), not this layer's.
 */
export function commandsForEvent(
  e: KeyboardEvent,
  bindings: readonly Keybinding[] = defaultKeybindings,
): string[] {
  return bindings
    .filter(([spec]) => eventMatchesChord(e, parseChord(spec)))
    .map(([, commandId]) => commandId);
}

/** Keys a slider acts on itself. */
const NUDGE_KEYS = new Set([
  "arrowleft",
  "arrowright",
  "arrowup",
  "arrowdown",
  "home",
  "end",
  "pageup",
  "pagedown",
]);

/**
 * Whether the focused control consumes this key, so the app must not also
 * act on it.
 *
 * Not simply "is a form field focused". Dragging an exposure slider leaves it
 * focused, and treating that like a text box swallowed every shortcut for as
 * long as the slider held focus — so in the darkroom, where the panel is all
 * sliders, rating a photograph with 1–5 quietly stopped working after the
 * first adjustment. A slider only wants the keys that nudge it; the digits
 * and letters mean nothing to it and belong to the app.
 */
export function focusOwnsKey(target: EventTarget | null, key: string): boolean {
  const el = target as (HTMLElement & { type?: string }) | null;
  if (!el) return false;
  if (el.tagName === "VIDEO" && (key === " " || key === "Enter")) return true;
  if (el.isContentEditable) return true;
  if (el.tagName === "BUTTON" && key === "Enter") return true;
  if (el.tagName === "SELECT" || el.tagName === "TEXTAREA") return true;
  if (el.tagName !== "INPUT") return false;
  switch (el.type) {
    case "range":
      return NUDGE_KEYS.has(key.toLowerCase());
    case "checkbox":
    case "radio":
      return key === " " || NUDGE_KEYS.has(key.toLowerCase());
    default:
      // Something you type into: every key is its own.
      return true;
  }
}

/** Tooltip with the command's chord appended ("… — ⌘I"); unbound commands
 * read unchanged. */
export function titleWithChord(
  title: string,
  commandId: string,
  bindings: readonly Keybinding[] = defaultKeybindings,
): string {
  const chord = chordsForCommand(commandId, bindings).map(formatChord)[0];
  return chord === undefined ? title : `${title} — ${chord}`;
}

/** Chords bound to a command, for display in the palette ("⌘K"). */
export function chordsForCommand(
  commandId: string,
  bindings: readonly Keybinding[] = defaultKeybindings,
): string[] {
  return bindings.filter(([, id]) => id === commandId).map(([spec]) => spec);
}

export function formatChord(spec: string): string {
  // "?" is already the shifted cap.
  if (spec === "shift+?") return "?";
  const parts = spec.split("+").filter(Boolean);
  if (spec.endsWith("+")) parts.push("+");
  return parts
    .map((part) => {
      switch (part) {
        case "mod":
          return isMac ? "⌘" : "Ctrl";
        case "shift":
          return isMac ? "⇧" : "Shift";
        case "alt":
          return isMac ? "⌥" : "Alt";
        case "escape":
          return "Esc";
        case "enter":
          return isMac ? "↵" : "Enter";
        case "arrowleft":
          return "←";
        case "arrowright":
          return "→";
        case "arrowup":
          return "↑";
        case "arrowdown":
          return "↓";
        case "backspace":
          return isMac ? "⌫" : "Backspace";
        default:
          return part.toUpperCase();
      }
    })
    .join(isMac ? "" : "+");
}
