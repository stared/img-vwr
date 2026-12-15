import { PhotoBadges } from "../../registry/badges";
import { getView } from "../../registry/views";
import { pairedName, siblingsOf } from "../../state/stacks";
import { useAppStore, useSelectedEntry, useVisibleEntries } from "../../state/store";

export function StatusBar() {
  const scope = useAppStore((s) => s.scope);
  const status = useAppStore((s) => s.status);
  const total = useAppStore((s) => s.entries.length);
  const viewMode = useAppStore((s) => s.viewMode);
  const galleryLayout = useAppStore((s) => s.galleryLayout);
  const index = useAppStore((s) => s.selectedIndex);
  const chosen = useAppStore((s) => s.selection.length);
  const img = useAppStore((s) => s.viewerImg);
  const visible = useVisibleEntries();
  const entry = useSelectedEntry();
  const allEntries = useAppStore((s) => s.entries);
  const stacking = useAppStore((s) => s.stacking);
  const siblings = entry && stacking ? siblingsOf(allEntries, entry) : [];

  const view = getView(galleryLayout);
  const looking = viewMode === "viewer" || view?.zoomable === true;
  const StatusControl = viewMode === "gallery" && total > 0 ? view?.StatusControl : undefined;

  const totalText = status === "loading" ? `${total}…` : `${total}`;
  const countText =
    visible.length === total ? `${totalText} images` : `${visible.length} of ${totalText}`;

  return (
    <footer className="statusbar">
      <span className="status-path path-tail" title={scope?.kind === "source" ? scope.arg : scope?.path}>
        <bdi>{scope === null
          ? "No folder open"
          : scope.kind === "folder"
            ? scope.path
            : `${scope.sourceId} · ${scope.label}`}</bdi>
      </span>
      {StatusControl && <StatusControl />}
      <span className="status-right">
        {entry && <PhotoBadges path={entry.path} place="status" />}
        {entry && <span className="status-name" title={pairedName(entry, siblings)}>{pairedName(entry, siblings)}</span>}
        {entry && chosen > 1 && (
          <button
            className="status-selected"
            title="Actions for the selection"
            onClick={(e) => useAppStore.getState().setImageMenu({ x: e.clientX, y: e.clientY })}
          >
            {chosen} selected
          </button>
        )}
        {entry && chosen <= 1 && (
          <span>
            {(index ?? 0) + 1} / {visible.length}
          </span>
        )}
        {looking && img && (
          <span>
            {img.width}×{img.height}
          </span>
        )}
        {!entry && total > 0 && <span>{countText}</span>}
      </span>
    </footer>
  );
}
