import type { ComponentType } from "react";

/** A registered viewer owns playback for its format. Stills use the photo canvas. */
type Viewer = ComponentType<{ path: string }>;
const viewers = new Map<string, Viewer>();

export function registerViewer(extension: string, viewer: Viewer) {
  if (viewers.has(extension)) throw new Error(`Duplicate viewer for ${extension}`);
  viewers.set(extension, viewer);
}

export function viewerFor(extension: string) {
  return viewers.get(extension.toLowerCase());
}
