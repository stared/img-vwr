import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { api, fileUrl, type FileEntry } from "../../ipc";
import { effectiveDims } from "../../state/derived";
import { groupStacks, pairedName, siblingsOf, stackCaption, stackKeyOf } from "../../state/stacks";
import { selectMode, useAppStore, useVisibleEntries } from "../../state/store";
import { PhotoBadges } from "../../registry/badges";
import { CropBadge, CroppedThumb } from "./CroppedThumb";

const REQUEST_DEBOUNCE_MS = 50;

const OVERSCAN = 6;

const GAP = 6;

/** Cells overlapping the viewport, widened by `overscan` on each side. */
export function stripRange(
  count: number,
  cellWidth: number,
  view: { scrollLeft: number; clientWidth: number },
  overscan = OVERSCAN,
): { first: number; last: number } {
  const pitch = cellWidth + GAP;
  return {
    first: Math.max(0, Math.min(count, Math.floor(view.scrollLeft / pitch) - overscan)),
    last: Math.min(count, Math.ceil((view.scrollLeft + view.clientWidth) / pitch) + overscan),
  };
}

interface StripCell {
  entry: FileEntry;
  /** Index into the visible list; null for a member shown only because its stack is spread. */
  index: number | null;
  key: string;
}

/** The visible list stays collapsed (selection indexes into it); spread-stack members are extras only the strip knows. */
export function stripCells(
  visible: FileEntry[],
  all: FileEntry[],
  expanded: Record<string, true>,
  stacking: boolean,
): StripCell[] {
  const cells: StripCell[] = [];
  visible.forEach((entry, index) => {
    const key = stackKeyOf(entry);
    // `all` is in disk-scan order, so members need the explicit sort to read as the shot sequence.
    const members =
      stacking && expanded[key] !== undefined
        ? [...(groupStacks(all).get(key) ?? [])].sort((a, b) => (a.path < b.path ? -1 : 1))
        : [];
    if (members.length < 2) {
      cells.push({ entry, index, key });
      return;
    }
    for (const member of members) {
      cells.push({ entry: member, index: member.path === entry.path ? index : null, key });
    }
  });
  return cells;
}

export function Filmstrip({ height }: { height: number }) {
  const entries = useVisibleEntries();
  const selectedIndex = useAppStore((s) => s.selectedIndex);
  const selection = useAppStore((s) => s.selection);
  const select = useAppStore((s) => s.select);
  const epoch = useAppStore((s) => s.epoch);
  const thumbs = useAppStore((s) => s.thumbs);
  const crops = useAppStore((s) => s.crops);
  const meta = useAppStore((s) => s.meta);
  const allEntries = useAppStore((s) => s.entries);
  const stacking = useAppStore((s) => s.stacking);
  const expandedStacks = useAppStore((s) => s.expandedStacks);
  const stripRef = useRef<HTMLDivElement>(null);

  const cells = useMemo(
    () => stripCells(entries, allEntries, expandedStacks, stacking),
    [entries, allEntries, expandedStacks, stacking],
  );
  const cellWidth = height - 12;
  const pitch = cellWidth + GAP;
  const total = Math.max(0, cells.length * pitch - GAP);

  const [view, setView] = useState({ scrollLeft: 0, clientWidth: 0 });
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setView({ scrollLeft: strip.scrollLeft, clientWidth: strip.clientWidth }),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    strip.addEventListener("scroll", measure, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      strip.removeEventListener("scroll", measure);
    };
  }, []);
  const { first, last } = stripRange(cells.length, cellWidth, view);

  // By position, not the DOM: the lead may not be mounted yet.
  useEffect(() => {
    const strip = stripRef.current;
    const at = cells.findIndex((c) => c.index !== null && c.index === selectedIndex);
    if (!strip || at < 0) return;
    const left = at * pitch;
    if (left < strip.scrollLeft || left + cellWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollTo({ left: left - (strip.clientWidth - cellWidth) / 2, behavior: "smooth" });
    }
  }, [selectedIndex]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const { thumbs: have, thumbErrors } = useAppStore.getState();
      const wanted = cells
        .slice(first, last)
        .map((c) => c.entry.path)
        .filter((path) => !(path in have) && !(path in thumbErrors));
      if (wanted.length > 0) void api.requestThumbnails(wanted, epoch);
    }, REQUEST_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [cells, first, last, epoch]);

  return (
    <div
      className="filmstrip"
      ref={stripRef}
      style={{ height }}
      onClick={(e) => {
        if (e.target === e.currentTarget || e.target === e.currentTarget.firstChild) select(null);
      }}
    >
      <div className="filmstrip-track" style={{ width: total }}>
      {cells.slice(first, last).map(({ entry, index, key }, i) => {
        const spread = stacking && expandedStacks[key] !== undefined;
        const siblings = stacking && index !== null ? siblingsOf(allEntries, entry) : [];
        const thumb = thumbs[entry.path];
        const member = index === null;
        // A collapsed pair is one photograph: a crop stored on either file crops the cell.
        const crop =
          crops[entry.path] ??
          (siblings.length > 0 && !spread
            ? siblings.map((s) => crops[s.path]).find((c) => c !== undefined)
            : undefined);
        const cellMeta = meta[entry.path];
        const dims = cellMeta === undefined ? null : effectiveDims(cellMeta);
        const cropped =
          crop !== undefined && dims !== null
            ? { crop, frame: dims.width / dims.height }
            : null;
        return (
          <button
            key={entry.path}
            className={[
              "filmstrip-cell",
              selection.includes(entry.path) ? "selected" : "",
              index !== null && index === selectedIndex ? "lead" : "",
              spread ? "unstacked" : "",
              member ? "member" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ left: (first + i) * pitch, width: cellWidth, height: cellWidth }}
            title={
              member
                ? `${entry.name} — in this stack; click to show it in front`
                : spread
                  ? `${entry.name} — the one in front; double-click to restack`
                  : siblings.length > 0
                    ? `${stackCaption(entry, siblings)} — double-click to spread the stack`
                    : stacking
                      ? stackCaption(entry, siblings)
                      : entry.name
            }
            onClick={(e) => {
              if (index === null) {
                useAppStore.getState().preferMember(entry.path);
                return;
              }
              useAppStore.getState().selectAt(index, selectMode(e));
            }}
            onDoubleClick={() => {
              if (index === null || (siblings.length === 0 && !spread)) return;
              useAppStore.getState().toggleStackExpanded(key);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              if (index === null) return;
              useAppStore.getState().selectForMenu(index);
              useAppStore.getState().setImageMenu({ x: e.clientX, y: e.clientY });
            }}
          >
            <span className="filmstrip-photo">
              <PhotoBadges path={entry.path} place="cell" />
              {cropped !== null && <CropBadge />}
              {thumb === undefined ? (
                <span className="filmstrip-placeholder" />
              ) : cropped !== null ? (
                <CroppedThumb src={fileUrl(thumb)} alt={entry.name} crop={cropped.crop} frame={cropped.frame} />
              ) : (
                <img src={fileUrl(thumb)} alt={entry.name} draggable={false} />
              )}
            </span>
            <span className="filmstrip-name">
              {siblings.length > 0 && !spread ? pairedName(entry, siblings) : entry.name}
            </span>
          </button>
        );
      })}
      </div>
    </div>
  );
}
