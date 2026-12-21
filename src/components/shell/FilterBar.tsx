import { folderCrumbs } from "../../state/paths";
import { literalInput } from "../literalInput";
import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";

import { executeCommand } from "../../registry/commands";
import { filterFieldsFor, getFilterField, type FilterField } from "../../registry/filters";
import { chordsForCommand, formatChord } from "../../registry/keybindings";
import { getSort, sortsFor, type SortChipSegment, type SortDir } from "../../registry/sorts";
import { allSources } from "../../registry/sources";
import { allViews, getView } from "../../registry/views";
import type { Sort } from "../../state/query";
import { activeFormats, formatGroupLabel, nameFilterText, OP_SYMBOL } from "../../state/query";
import type { Scope } from "../../state/store";
import { useAppStore, useVisibleEntries } from "../../state/store";
import { ZoomBar } from "../viewer/ZoomBar";
import { FormatMenuItems, opHint } from "./filterMenus";

/** A parameterized sort whose parameter is unset contributes one "collect" row that gathers it. */
type SortRow =
  | { kind: "sort"; sort: Sort; label: string; hint: string }
  | { kind: "collect"; providerId: string; label: string; hint: string };

function sortOptions(scope: Scope | null): SortRow[] {
  return sortsFor(scope).flatMap((provider): SortRow[] => {
    if (provider.param !== null && !provider.param.isSet()) {
      return [
        {
          kind: "collect",
          providerId: provider.id,
          label: provider.param.collectLabel,
          hint: provider.param.collectHint,
        },
      ];
    }
    const dirs: SortDir[] =
      provider.defaultDir === "asc" ? ["asc", "desc"] : ["desc", "asc"];
    return dirs.map((dir) => ({
      kind: "sort",
      sort: { key: provider.id, dir },
      label: provider.label,
      hint: provider.hints[dir],
    }));
  });
}

function fieldHint(field: FilterField): string {
  switch (field.kind) {
    case "action":
      return "";
    case "menu":
      return field.hint;
    case "select":
    case "flags":
      return "›";
    case "range":
      return field.spec.ops.map((op) => OP_SYMBOL[op]).join(" ");
  }
}

/** A clause's operator, shown in place of the colon; clicking it steps to the next. */
interface ChipOp {
  text: string;
  title: string;
  next: () => void;
}

/** Menus can be wider than their chip or the entire gallery. Keep them inside the window. */
function FilterMenu({ children, end = false }: { children: ReactNode; end?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current;
    const anchor = menu?.parentElement;
    if (!menu || !anchor) return;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const left = end ? rect.right - menu.offsetWidth : rect.left;
      menu.style.left = `${Math.max(8, Math.min(left, window.innerWidth - menu.offsetWidth - 8))}px`;
      menu.style.top = `${rect.bottom + 4}px`;
      menu.style.maxHeight = `${window.innerHeight - rect.bottom - 12}px`;
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(menu);
    observer.observe(anchor);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [end]);
  return <div ref={ref} className={end ? "filter-menu sort-menu" : "filter-menu"}>{children}</div>;
}

function EditableChip({
  chipKey,
  value,
  title,
  op,
  onRemove,
  renderMenu,
}: {
  chipKey: string;
  value: ReactNode;
  title?: string;
  op?: ChipOp;
  onRemove?: () => void;
  renderMenu: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const bodyTitle = title ?? (typeof value === "string" ? value : `edit ${chipKey} filter`);
  const label = typeof value === "string" ? <span className="chip-label">{value}</span> : value;
  return (
    <div className="chip-wrap">
      <span className={`chip chip-edit${onRemove ? " chip-removable" : ""}`}>
        {op === undefined ? (
          <button className="chip-body" title={bodyTitle} onClick={() => setOpen(!open)}>
            <span className="chip-key">{chipKey}:</span> {label}
          </button>
        ) : (
          <>
            <button className="chip-body chip-lead" title={bodyTitle} onClick={() => setOpen(!open)}>
              <span className="chip-key">{chipKey}</span>
            </button>
            <button className="chip-op chip-seg-live" title={op.title} onClick={op.next}>
              {op.text}
            </button>
            <button className="chip-body chip-value" title={bodyTitle} onClick={() => setOpen(!open)}>
              {label}
            </button>
          </>
        )}
        {onRemove && (
          <button className="chip-x" title={`remove ${chipKey} filter`} onClick={onRemove}>
            ×
          </button>
        )}
      </span>
      {open && (
        <>
          <div className="menu-backdrop" onClick={close} />
          <FilterMenu>{renderMenu(close)}</FilterMenu>
        </>
      )}
    </div>
  );
}

function ScopeChip({ scope }: { scope: Scope }) {
  const promptCommand = useAppStore((s) => s.promptCommand);
  const openFolder = useAppStore((s) => s.openFolder);
  const chipKey = scope.kind === "folder" ? "path" : scope.sourceId;
  const value =
    scope.kind === "folder"
      ? folderCrumbs(scope.path).slice(-2).map((part) => part.label).join("/").replace(/\/$/, "") +
        (scope.recursive ? "/**" : "/")
      : scope.label;
  return (
    <EditableChip
      chipKey={chipKey}
      value={scope.kind === "folder" ? <span className="chip-label path-tail"><bdi>{value}</bdi></span> : value}
      title={scope.kind === "folder" ? scope.path : scope.arg}
      renderMenu={(close) => (
        <>
          {scope.kind === "folder" && (
            <button
              onClick={() => {
                void openFolder(scope.path, !scope.recursive);
                close();
              }}
            >
              Include subfolders <span className="menu-hint">**</span>
              <span className="menu-check">{scope.recursive ? "✓" : ""}</span>
            </button>
          )}
          <button
            onClick={() => {
              executeCommand("folder.open", { store: useAppStore });
              close();
            }}
          >
            <span>Open Folder…</span>
            <span className="menu-key">
              {chordsForCommand("folder.open").map(formatChord)[0]}
            </span>
          </button>
          {allSources().map((source) => (
            <button
              key={source.id}
              onClick={() => {
                promptCommand(`source.${source.id}`);
                close();
              }}
            >
              {source.title}
            </button>
          ))}
        </>
      )}
    />
  );
}

function AddFilterMenu({ scope }: { scope: Scope }) {
  const [open, setOpen] = useState(false);
  const [subId, setSubId] = useState<string | null>(null);
  const close = () => {
    setOpen(false);
    setSubId(null);
  };

  const fields = filterFieldsFor(scope);
  const found = subId === null ? undefined : fields.find((f) => f.id === subId);
  const sub = found !== undefined && found.kind !== "action" ? found : undefined;

  return (
    <div className="filter-add">
      <button
        className="chip chip-add"
        title="add filter — F finds by name"
        onClick={() => (open ? close() : setOpen(true))}
      >
        +
      </button>
      {open && (
        <>
          <div className="menu-backdrop" onClick={close} />
          <FilterMenu>
            {sub === undefined ? (
              <>
                <span className="menu-section">Filter by</span>
                {fields.map((field) => (
                  <button
                    key={field.id}
                    onClick={() => {
                      if (field.kind === "action") {
                        field.pick();
                        close();
                      } else {
                        setSubId(field.id);
                      }
                    }}
                  >
                    {field.label} <span className="menu-hint">{fieldHint(field)}</span>
                  </button>
                ))}
              </>
            ) : (
              <>
                <button className="menu-back" onClick={() => setSubId(null)}>
                  ‹ {sub.label}
                </button>
                <sub.Menu close={close} />
              </>
            )}
          </FilterMenu>
        </>
      )}
    </div>
  );
}

function SortChip({ scope, sort }: { scope: Scope; sort: Sort }) {
  const setSort = useAppStore((s) => s.setSort);

  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [openSeg, setOpenSeg] = useState<number | null>(null);
  const [editingSeg, setEditingSeg] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  /** Provider id whose parameter is being collected in the chip right now. */
  const [collecting, setCollecting] = useState<string | null>(null);
  const editRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingSeg !== null) editRef.current?.focus();
  }, [editingSeg]);

  const activeProvider = getSort(sort.key);
  // While collecting, the chip shows the PENDING sort's segments instead.
  const collectingProvider = collecting === null ? undefined : getSort(collecting);
  const provider = collectingProvider ?? activeProvider;
  // Segments read their sort's own state outside React; its subscription keeps the chip text live.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const param = provider?.param ?? null;
  useEffect(() => param?.subscribe(redraw), [param]);
  const segments: SortChipSegment[] =
    provider === undefined
      ? [{ kind: "text", text: sort.key }]
      : provider.param === null
        ? [{ kind: "text", text: provider.label }]
        : provider.param.segments();

  const cancelCollect = () => {
    setCollecting(null);
    setEditingSeg(null);
  };
  const closeAll = () => {
    setSortMenuOpen(false);
    setOpenSeg(null);
  };
  const toggleSortMenu = () => {
    cancelCollect();
    setOpenSeg(null);
    setSortMenuOpen(!sortMenuOpen);
  };
  const startCollect = (providerId: string) => {
    const pending = getSort(providerId);
    if (pending === undefined || pending.param === null) return;
    const editIndex = pending.param.segments().findIndex((s) => s.kind === "edit");
    setCollecting(providerId);
    setEditingSeg(editIndex >= 0 ? editIndex : null);
    setEditText("");
    closeAll();
  };

  const openSegment = openSeg === null ? undefined : segments[openSeg];
  const SegMenu = openSegment?.kind === "menu" ? openSegment.Menu : undefined;

  return (
    <div className="sort-control">
      <span className={`chip chip-sort chip-edit${provider?.param ? " chip-removable" : ""}`}>
        <button className="chip-seg" title="change sort" onClick={toggleSortMenu}>
          <span className="chip-key">sort:</span>
        </button>
        {segments.map((seg, i) => {
          if (seg.kind === "edit" && editingSeg === i) {
            return (
              <input
                {...literalInput}
                key={i}
                ref={editRef}
                value={editText}
                placeholder={seg.placeholder}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && editText.trim()) {
                    seg.commit(editText);
                    cancelCollect();
                  }
                  if (e.key === "Escape") {
                    cancelCollect();
                    e.stopPropagation();
                  }
                }}
                // While collecting, blur must not close the input — the model may be picked first; the backdrop handles clicks.
                onBlur={() => {
                  if (collecting === null) setEditingSeg(null);
                }}
              />
            );
          }
          const onClick =
            seg.kind === "text"
              ? toggleSortMenu
              : seg.kind === "edit"
                ? () => {
                    setEditText(seg.prefill);
                    setEditingSeg(i);
                    closeAll();
                  }
                : () => {
                    setSortMenuOpen(false);
                    setOpenSeg(openSeg === i ? null : i);
                  };
          return (
            <button
              key={i}
              className={`chip-seg${seg.kind === "text" ? "" : " chip-seg-live"}`}
              title={`${seg.text} — ${seg.kind === "text" ? "change sort" : seg.kind === "edit" ? "click to edit" : "click to change"}`}
              onClick={onClick}
            >
              {seg.text}
            </button>
          );
        })}
        {collecting === null && (
          <button
            className="chip-seg"
            title="flip direction"
            onClick={() => setSort({ key: sort.key, dir: sort.dir === "asc" ? "desc" : "asc" })}
          >
            {sort.dir === "asc" ? "↑" : "↓"}
          </button>
        )}
        {collecting === null && provider !== undefined && provider.param !== null && (
          <button className="chip-x" title="remove this sort" onClick={provider.param.clear}>
            ×
          </button>
        )}
      </span>

      {collecting !== null && <div className="menu-backdrop" onClick={cancelCollect} />}

      {SegMenu !== undefined && (
        <>
          <div className="menu-backdrop" onClick={closeAll} />
          <FilterMenu end>
            <SegMenu close={closeAll} />
          </FilterMenu>
        </>
      )}

      {sortMenuOpen && (
        <>
          <div className="menu-backdrop" onClick={closeAll} />
          <FilterMenu end>
            {sortOptions(scope).map((row) => {
              if (row.kind === "collect") {
                return (
                  <button
                    key={`collect-${row.providerId}`}
                    onClick={() => startCollect(row.providerId)}
                  >
                    <span>{row.label}</span>
                    <span className="menu-hint">{row.hint}</span>
                    <span className="menu-check"></span>
                  </button>
                );
              }
              const active = row.sort.key === sort.key && row.sort.dir === sort.dir;
              return (
                <button
                  key={`${row.sort.key}-${row.sort.dir}`}
                  onClick={() => {
                    setSort(row.sort);
                    closeAll();
                  }}
                >
                  <span>
                    {row.label} {row.sort.dir === "asc" ? "↑" : "↓"}
                  </span>
                  <span className="menu-hint">{row.hint}</span>
                  <span className="menu-check">{active ? "✓" : ""}</span>
                </button>
              );
            })}
          </FilterMenu>
        </>
      )}
    </div>
  );
}

export function FilterBar() {
  const scope = useAppStore((s) => s.scope);
  const query = useAppStore((s) => s.query);
  const findOpen = useAppStore((s) => s.findOpen);
  const setNameFilter = useAppStore((s) => s.setNameFilter);
  const setFindOpen = useAppStore((s) => s.setFindOpen);
  const clearFormatFilter = useAppStore((s) => s.clearFormatFilter);
  const clearSelectFilter = useAppStore((s) => s.clearSelectFilter);
  const toggleRangeFilter = useAppStore((s) => s.toggleRangeFilter);
  const negateSelectFilter = useAppStore((s) => s.negateSelectFilter);
  const setRangeOp = useAppStore((s) => s.setRangeOp);
  const galleryLayout = useAppStore((s) => s.galleryLayout);
  const viewMode = useAppStore((s) => s.viewMode);
  const setGalleryLayout = useAppStore((s) => s.setGalleryLayout);
  const closeViewer = useAppStore((s) => s.closeViewer);
  const total = useAppStore((s) => s.entries.length);
  const visible = useVisibleEntries().length;
  const currentView = getView(galleryLayout);

  const inputRef = useRef<HTMLInputElement>(null);

  const nameText = nameFilterText(query);
  const formats = activeFormats(query);
  const showFind = findOpen || nameText !== "";

  useEffect(() => {
    if (findOpen) inputRef.current?.focus();
  }, [findOpen]);

  if (!scope) return null;

  const formatLabels = formats.map(formatGroupLabel).join(", ");

  return (
    <div className="filterbar">
      <ScopeChip scope={scope} />

      {showFind && (
        <span className="chip">
          <span className="chip-key">name:</span>
          <input
            {...literalInput}
            ref={inputRef}
            value={nameText}
            placeholder="find…"
            onChange={(e) => setNameFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              if (nameText) setNameFilter("");
              else setFindOpen(false);
              e.stopPropagation();
            }}
            onBlur={() => {
              if (!nameText) setFindOpen(false);
            }}
          />
        </span>
      )}

      {formats.length > 0 && (
        <EditableChip
          chipKey="type"
          value={formatLabels}
          onRemove={clearFormatFilter}
          renderMenu={() => <FormatMenuItems />}
        />
      )}

      {query.filters.map((filter) => {
        if (filter.kind !== "select" && filter.kind !== "range") {
          return null; // name and format have dedicated chips above
        }
        const field = getFilterField(filter.field);
        let op: ChipOp | undefined;
        let value: ReactNode = filter.kind === "range" ? filter.label : "";
        if (filter.kind === "select") {
          // A photo has many tags or people but one camera: "a person in it ∈ {…}" vs "its camera =".
          const many = field?.kind === "flags";
          const [yes, no] = many ? ["∈", "∉"] : ["=", "≠"];
          const [says, unsays] = many ? ["one of", "none of"] : ["is", "is not"];
          op = {
            text: filter.negate ? no : yes,
            title: filter.negate ? `${unsays} — click for ${says}` : `${says} — click for ${unsays}`,
            next: () => negateSelectFilter(filter.field),
          };
          value =
            field?.kind === "flags"
              ? field.describe(filter.values)
              : filter.values === "any"
                ? "any"
                : filter.values.join(", ");
        } else if (field?.kind === "range") {
          const { ops, input } = field.spec;
          const current = field.spec.initial(filter).op;
          const following = ops[(ops.indexOf(current) + 1) % ops.length] ?? current;
          op = {
            text: OP_SYMBOL[current],
            title: `${opHint(input, current)} — click for ${opHint(input, following)}`,
            next: () => setRangeOp(filter.field, following),
          };
        }
        return (
          <EditableChip
            key={`${filter.kind}-${filter.field}`}
            chipKey={filter.field}
            value={value}
            op={op}
            onRemove={() =>
              filter.kind === "select"
                ? clearSelectFilter(filter.field)
                : toggleRangeFilter(filter.field, filter.from, filter.to, filter.label)
            }
            renderMenu={(close) =>
              // A clause whose field is gone (uninstalled plugin) has no menu.
              field !== undefined && field.kind !== "action" ? <field.Menu close={close} /> : null
            }
          />
        );
      })}

      <AddFilterMenu scope={scope} />

      {viewMode === "viewer" ? (
        <div className="filterbar-right">
          <button className="chip back-chip" onClick={closeViewer} title="close this photo">
            ← back to {(currentView?.label ?? galleryLayout).toLowerCase()}
            <span className="menu-key">esc</span>
          </button>
        </div>
      ) : (
      <div className="filterbar-right">
      <span className="result-count" title={`${total} images in the input`}>
        {visible} result{visible === 1 ? "" : "s"}
      </span>
      <EditableChip
        chipKey="view"
        value={currentView?.label ?? galleryLayout}
        title="change how the results render"
        renderMenu={(close) => (
          <>
            {allViews().map((view) => {
              const chord = chordsForCommand(`view.${view.id}`).map(formatChord)[0];
              return (
                <button
                  key={view.id}
                  onClick={() => {
                    setGalleryLayout(view.id);
                    close();
                  }}
                >
                  <span>{view.label}</span>
                  <span className="menu-hint">{view.hint}</span>
                  {chord !== undefined && <span className="menu-key">{chord}</span>}
                  <span className="menu-check">{galleryLayout === view.id ? "✓" : ""}</span>
                </button>
              );
            })}
            {currentView !== undefined && currentView.Knobs !== null && <currentView.Knobs />}
          </>
        )}
      />

      <SortChip scope={scope} sort={query.sort} />

      {currentView?.zoomable === true && <ZoomBar />}
      </div>
      )}
    </div>
  );
}
