import { isMac } from "../../platform";
import { isRawEntry } from "../../state/stacks";
import { open } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useMemo, useRef, useState } from "react";

import { api, type Exported } from "../../ipc";
import {
  candidatesOf,
  planAll,
  nativeSizeOf,
  QUALITY_MARKS,
  QUALITY_MAX,
  QUALITY_MIN,
  qualityLabel,
  sizeFromSlider,
  sizeLabel,
  sizeMarksFor,
  sizeScaleFor,
  sliderFromSize,
  summaryOf,
  type Candidate,
} from "../../state/export";
import { effectiveDims } from "../../state/derived";
import { chosenEntries, filesBehind, stacksCollapse, useAppStore } from "../../state/store";
import { parseNumber, Slider } from "./Slider";

type Phase =
  | { kind: "setting-up" }
  | { kind: "running"; done: number; total: number; now: string }
  | { kind: "done"; written: Exported[]; failed: { path: string; error: string }[]; stopped: boolean };

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="export-row">
      <span className="export-row-label">{label}</span>
      <div className="export-row-choices">{children}</div>
    </div>
  );
}

function Choice({
  on,
  onClick,
  title,
  children,
}: {
  on: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={on ? "export-choice on" : "export-choice"}
      title={title}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function ExportDialog() {
  const exportOpen = useAppStore((s) => s.exportOpen);
  return exportOpen ? <ExportSheet /> : null;
}

function ExportSheet() {
  const [failedToLoad, setFailedToLoad] = useState(false);
  const setExportOpen = useAppStore((s) => s.setExportOpen);
  const dialog = useRef<HTMLDialogElement>(null);

  const options = useAppStore((s) => s.exportOptions);
  const setOptions = useAppStore((s) => s.setExportOptions);
  const folder = useAppStore((s) => s.exportFolder);
  const setFolder = useAppStore((s) => s.setExportFolder);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "setting-up" });
  /** Set by the Stop button; the loop reads it between files. */
  const stopped = useRef(false);

  // Edits are asked over all stack files, so an edit on the raw counts for the JPEG fronting it.
  useEffect(() => {
    const sheet = dialog.current;
    sheet?.showModal();
    sheet?.focus();
    const state = useAppStore.getState();
    const chosen = chosenEntries(state);
    const paths = filesBehind(state, chosen).map((entry) => entry.path);
    let live = true;
    void api.developEditedPaths(paths).then(
      (edited) => {
        if (live) setCandidates(candidatesOf(chosen, state.entries, new Set(edited), stacksCollapse(state)));
      },
      () => {
        if (live) setFailedToLoad(true);
      },
    );
    return () => {
      live = false;
      sheet?.close();
    };
  }, []);

  const planned = useMemo(
    () => (candidates ? planAll(candidates, options) : []),
    [candidates, options],
  );

  // Serial on purpose: each render holds a sensor's worth of floats and the pipeline is already parallel inside.
  const run = async () => {
    if (folder === null || planned.length === 0) return;
    stopped.current = false;
    const written: Exported[] = [];
    const failed: { path: string; error: string }[] = [];
    for (const [at, item] of planned.entries()) {
      // Stop is honored between files, never mid-write.
      if (stopped.current) break;
      setPhase({ kind: "running", done: at, total: planned.length, now: item.entry.name });
      try {
        written.push(
          await api.developExport(item.job, {
            folder,
            format: options.format,
            size: options.size,
          }),
        );
      } catch (error) {
        failed.push({ path: item.entry.name, error: String(error) });
      }
    }
    setPhase({ kind: "done", written, failed, stopped: stopped.current });
  };

  // Measured over every stack file: the raw a render comes from is usually the larger of the pair.
  const meta = useAppStore((s) => s.meta);
  const native = useMemo(
    () =>
      nativeSizeOf(candidates?.flatMap((c) => c.stack) ?? [], (path) => {
        const entry = meta[path];
        return entry ? effectiveDims(entry) : null;
      }),
    [candidates, meta],
  );
  const scale = useMemo(() => sizeScaleFor(native.longest), [native.longest]);
  const sizeMarks = useMemo(() => sizeMarksFor(scale), [scale]);

  const close = () => {
    if (phase.kind !== "running") setExportOpen(false);
  };

  const chooseFolder = async () => {
    const picked = await open({
      directory: true,
      title: "Export to",
      defaultPath: folder ?? undefined,
    });
    if (typeof picked === "string") setFolder(picked);
  };

  const quality = options.format.kind === "jpeg" ? options.format.quality : null;

  return (
    <dialog
      className="export-dialog"
      ref={dialog}
      aria-label="Export"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        } else if (event.key === "Enter" && event.target === dialog.current && phase.kind === "setting-up") {
          event.preventDefault();
          void run();
        }
      }}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={close}
    >
      <div className="export-sheet" onClick={(e) => e.stopPropagation()}>
        <h3>Export</h3>

        {phase.kind === "setting-up" && (
          <>
            <Row label="format">
              <Choice
                on={options.format.kind === "jpeg"}
                title="What a photograph is shared as."
                onClick={() =>
                  setOptions({ ...options, format: { kind: "jpeg", quality: quality ?? 90 } })
                }
              >
                JPEG
              </Choice>
              <Choice
                on={options.format.kind === "png"}
                title="Lossless, and several times the size. For pixels that will be edited again."
                onClick={() => setOptions({ ...options, format: { kind: "png" } })}
              >
                PNG
              </Choice>
            </Row>

            {options.format.kind === "jpeg" && (
              <Row label="quality">
                <Slider
                  label=""
                  accessibleLabel="JPEG quality"
                  value={quality ?? 90}
                  neutral={QUALITY_MIN}
                  min={QUALITY_MIN}
                  max={QUALITY_MAX}
                  step={1}
                  display={qualityLabel(quality ?? 90)}
                  parse={parseNumber}
                  ticks={QUALITY_MARKS.map((mark) => ({ at: mark.at, title: mark.note }))}
                  layout="inline"
                  title="How hard the JPEG encoder squeezes. The marks are the qualities people actually use; anything between them is a real answer too."
                  onChange={(next) =>
                    setOptions({ ...options, format: { kind: "jpeg", quality: next } })
                  }
                />
              </Row>
            )}

            <Row label="longest edge">
              <Slider
                label=""
                accessibleLabel="Longest edge"
                value={sliderFromSize(options.size, scale)}
                neutral={0}
                min={0}
                max={1}
                step={0.001}
                display={sizeLabel(options.size, native)}
                // Typed values are pixels; the track's 0..1 position is an implementation detail of the log scale.
                parse={(text) => {
                  const pixels = parseNumber(text);
                  return pixels === null
                    ? null
                    : sliderFromSize({ kind: "longest", pixels }, scale);
                }}
                ticks={sizeMarks.map((mark) => ({
                  at: sliderFromSize(mark.size, scale),
                  title: mark.note,
                }))}
                layout="inline"
                title="The longest edge of the exported file. Logarithmic, because that is how these numbers are spaced; the track ends at the largest photograph selected, and the last stop is full size."
                onChange={(position) =>
                  setOptions({ ...options, size: sizeFromSlider(position, scale) })
                }
              />
            </Row>

            {options.format.kind === "jpeg" && (
              <Row label="unedited">
                <Choice
                  on={options.unedited === "camera-jpg"}
                  title="Use the original JPEG when available. Full-size JPEGs are copied unchanged."
                  onClick={() => setOptions({ ...options, unedited: "camera-jpg" })}
                >
                  the camera's JPG
                </Choice>
                <Choice
                  on={options.unedited === "render"}
                  title="Develop every frame through the same pipeline, so the whole set matches."
                  onClick={() => setOptions({ ...options, unedited: "render" })}
                >
                  developed like the rest
                </Choice>
              </Row>
            )}

            <p className="export-summary" role="status">
              {failedToLoad ? "Couldn’t load edits. Close Export and try again." :
                candidates ? summaryOf(planned, options.size) : "Checking edits…"}
            </p>
            {!isMac && planned.some(({ job, entry }) => job.kind === "render" && isRawEntry(entry)) && (
              <p className="export-note">RAW files use the embedded JPEG at its available resolution. Files without a readable preview will be skipped.</p>
            )}
            {options.size.kind === "full" && planned.some(({ job }) => job.kind === "copy") && (
              <p className="export-note">Copied JPEGs keep their original quality.</p>
            )}

            <div className="export-actions">
              <button type="button" className="export-folder" title={folder ?? ""} onClick={() => void chooseFolder()}>
                {folder === null ? "choose a folder…" : `to: ${folder}`}
              </button>
              <button type="button" className="export-choice" onClick={close}>Cancel</button>
              <button
                type="button"
                className="export-go"
                disabled={folder === null || planned.length === 0}
                onClick={() => void run()}
              >
                Export
              </button>
            </div>
          </>
        )}

        {phase.kind === "running" && (
          <>
            <p className="export-summary">
              {phase.done} of {phase.total} — {phase.now}
            </p>
            <div className="export-progress">
              <span style={{ width: `${(phase.done / Math.max(1, phase.total)) * 100}%` }} />
            </div>
            <div className="export-actions">
              <span className="export-note">writing to {folder}</span>
              <button
                type="button"
                className="export-folder stop"
                onClick={() => {
                  stopped.current = true;
                }}
              >
                stop after this one
              </button>
            </div>
          </>
        )}

        {phase.kind === "done" && (
          <>
            <p className="export-summary">
              {phase.written.length} exported
              {phase.failed.length > 0 ? `, ${phase.failed.length} could not be` : ""}
              {phase.stopped ? " — stopped" : ""}
            </p>
            {phase.failed.length > 0 && (
              <ul className="export-failed">
                {phase.failed.map((f) => (
                  <li key={f.path}>
                    {f.path}: {f.error}
                  </li>
                ))}
              </ul>
            )}
            <div className="export-actions">
              {phase.written[0] !== undefined && (
                <button
                  type="button"
                  className="export-folder"
                  title={folder ?? ""}
                  onClick={() => void revealItemInDir(phase.written[0]?.path ?? "")}
                >
                  Show in folder
                </button>
              )}
              <button
                type="button"
                className="export-folder"
                onClick={() => setPhase({ kind: "setting-up" })}
              >
                export again
              </button>
              <button type="button" className="export-go" onClick={close}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
