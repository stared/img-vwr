import { isMovie } from "../state/media";
import { registerCommand, type CommandContext } from "../registry/commands";
import { useDevelopStore } from "../state/develop";
import { isLocal } from "../ipc";
import { chosenEntries, showsInspector, useAppStore } from "../state/store";

function hasSession(): boolean {
  return useDevelopStore.getState().session !== null;
}

/** Export is the only path developed pixels leave by, always into a user-picked folder — never beside the originals. */
export function registerDevelopCommands(): void {
  registerCommand({
    id: "develop.export",
    title: "Export…",
    input: null,
    keywords: ["save", "jpeg", "png", "render", "develop", "share"],
    menus: [{ menu: "image", section: "develop", submenu: null, label: "Export…" }],
    when: (ctx: CommandContext) => {
      const s = ctx.store.getState();
      return s.scope?.kind === "folder" && s.selection.some((path) => !isMovie(path));
    },
    run: () => {
      useAppStore.getState().setExportOpen(true);
    },
  });

  registerCommand({
    id: "develop.crop",
    title: "Crop & Straighten",
    input: null,
    keywords: ["crop", "straighten", "rotate", "aspect", "trim"],
    menus: [{ menu: "image", section: "develop", submenu: null, label: "Crop & Straighten" }],
    when: hasSession,
    run: () => {
      const s = useDevelopStore.getState();
      s.setCropping(!s.cropping);
    },
  });

  // Bound to Enter/Escape ahead of the keys' ordinary meanings, only mid-crop.
  registerCommand({
    id: "develop.cropDone",
    title: "Crop: Done",
    input: null,
    keywords: ["apply", "commit", "finish crop"],
    menus: [],
    when: () => useDevelopStore.getState().cropping,
    run: () => {
      useDevelopStore.getState().setCropping(false);
    },
  });

  registerCommand({
    id: "develop.cropCancel",
    title: "Crop: Cancel",
    input: null,
    keywords: ["revert crop", "undo crop", "abandon"],
    menus: [],
    when: () => useDevelopStore.getState().cropping,
    run: () => {
      useDevelopStore.getState().cancelCrop();
    },
  });

  registerCommand({
    id: "develop.reset",
    title: "Reset Develop Settings",
    input: null,
    keywords: ["revert", "neutral", "undo edit"],
    menus: [{ menu: "image", section: "develop", submenu: null, label: "Reset Develop" }],
    when: hasSession,
    run: async () => {
      await useDevelopStore.getState().reset();
    },
  });

  registerCommand({
    id: "develop.focusMap",
    title: "Toggle Focus Map",
    input: null,
    keywords: ["sharpness", "overlay", "analysis", "in focus"],
    menus: [],
    when: hasSession,
    run: () => {
      const { session, setOverlay } = useDevelopStore.getState();
      if (!session) return;
      setOverlay(session.overlay === "sharpness" ? "none" : "sharpness");
    },
  });

  registerCommand({
    id: "develop.copy",
    title: "Copy Develop Settings",
    input: null,
    keywords: ["clipboard", "settings", "sync", "apply to"],
    menus: [{ menu: "image", section: "develop", submenu: null, label: "Copy Develop Settings" }],
    when: hasSession,
    run: () => {
      useDevelopStore.getState().copySettings();
    },
  });

  registerCommand({
    id: "develop.paste",
    title: "Paste Develop Settings",
    input: null,
    keywords: ["clipboard", "settings", "sync", "apply"],
    menus: [{ menu: "image", section: "develop", submenu: null, label: "Paste Develop Settings" }],
    when: () => hasSession() && useDevelopStore.getState().copied !== null,
    run: async (ctx: CommandContext) => {
      const paths = chosenEntries(ctx.store.getState())
        .map((e) => e.path)
        .filter((path) => isLocal(path) && !isMovie(path));
      await useDevelopStore.getState().pasteSettings(paths);
    },
  });

  registerCommand({
    id: "develop.compare",
    title: "Compare With Before",
    input: null,
    keywords: ["before", "after", "original", "toggle", "preview"],
    menus: [],
    when: hasSession,
    run: () => {
      useDevelopStore.getState().toggleComparing();
    },
  });

  registerCommand({
    id: "develop.autoTone",
    title: "Auto Tone",
    input: null,
    keywords: ["auto", "exposure", "brightness", "levels"],
    menus: [{ menu: "image", section: "develop", submenu: null, label: "Auto Tone" }],
    when: hasSession,
    run: async () => {
      await useDevelopStore.getState().autoTone();
    },
  });

  registerCommand({
    id: "develop.autoWhiteBalance",
    title: "Auto White Balance",
    input: null,
    keywords: ["auto", "colour", "color", "temperature", "neutral", "cast"],
    menus: [{ menu: "image", section: "develop", submenu: null, label: "Auto White Balance" }],
    when: () => useDevelopStore.getState().session?.info.rendering === "sceneReferred",
    run: async () => {
      await useDevelopStore.getState().autoWhiteBalance();
    },
  });

  registerCommand({
    id: "develop.panel",
    title: "Show Develop Panel",
    input: null,
    when: () => true,
    keywords: ["exposure", "white balance", "edit"],
    menus: [],
    run: ({ store }: CommandContext) => {
      if (!showsInspector(store.getState())) store.getState().toggleInspector();
    },
  });
}
