import { IconPencil } from "@tabler/icons-react";
import { PortraitPicker } from "./PortraitPicker";
import { automaticPortrait, chosenPortrait, usePortraits } from "./portraits";
import { literalInput } from "../../components/literalInput";
import { useEffect, useRef, useState } from "react";

import { api, fileUrl, type PersonCluster } from "../../ipc";
import { selectValues } from "../../state/query";
import { useAppStore } from "../../state/store";
import { decodePick, encodePick, withPersonRenamed, withPersonToggled } from "./pick";
import { localJpegPaths, PERSON_MERGE, refreshPeople, usePeopleStore } from "./store";

/** While the scan runs, people re-cluster this often from the photos scanned so far. */
const PARTIAL_REFRESH_MS = 5000;

function PersonShape({ x, hollow, faded }: { x: number; hollow: boolean; faded: boolean }) {
  return (
    <g
      transform={`translate(${x} 0)`}
      opacity={faded ? 0.45 : 1}
      fill={hollow ? "none" : "currentColor"}
      stroke={hollow ? "currentColor" : "none"}
      strokeWidth={hollow ? 1.6 : 0}
    >
      <circle cx="8" cy="4.6" r="3.1" />
      <path d="M2.2 14.6a5.8 5.8 0 0 1 11.6 0Z" />
    </g>
  );
}

export function SoloIcon() {
  return (
    <svg viewBox="0 0 16 16" className="role-icon" aria-label="solo">
      <PersonShape x={0} hollow={false} faded={false} />
    </svg>
  );
}

export function GroupIcon() {
  return (
    <svg viewBox="0 0 22 16" className="role-icon role-icon-wide" aria-label="group">
      <PersonShape x={6} hollow={false} faded={true} />
      <PersonShape x={0} hollow={false} faded={false} />
    </svg>
  );
}

export function BgIcon() {
  return (
    <svg viewBox="0 0 16 16" className="role-icon" aria-label="background">
      <PersonShape x={0} hollow={true} faded={false} />
    </svg>
  );
}

function countTags(
  person: PersonCluster,
): { key: string; Icon: () => React.JSX.Element; n: number; dim: boolean }[] {
  const tags = [];
  if (person.solo.length > 0)
    tags.push({ key: "solo", Icon: SoloIcon, n: person.solo.length, dim: false });
  if (person.few.length > 0)
    tags.push({ key: "few", Icon: GroupIcon, n: person.few.length, dim: false });
  if (person.background.length > 0)
    tags.push({ key: "bg", Icon: BgIcon, n: person.background.length, dim: true });
  return tags;
}

export function personLabel(person: PersonCluster): string {
  return person.name ?? `person ${person.id}`;
}

export function CountsRow({ person }: { person: PersonCluster }) {
  return (
    <span className="person-counts">
      {countTags(person).map(({ key, Icon, n, dim }) => (
        <span key={key} className={dim ? "person-bg" : ""}>
          <Icon />
          {n}
        </span>
      ))}
    </span>
  );
}

export function PeoplePanel() {
  const scope = useAppStore((s) => s.scope);
  const entryCount = useAppStore((s) => s.entries.length);
  const status = useAppStore((s) => s.status);
  const people = usePeopleStore((s) => s.people);
  const progress = usePeopleStore((s) => s.progress);
  const epoch = useAppStore((s) => s.epoch);
  const query = useAppStore((s) => s.query);
  const setSelectValues = useAppStore((s) => s.setSelectValues);
  const pick = decodePick(selectValues(query, "person"));
  const picked = (id: string) => pick.who !== "any" && pick.who.includes(id);
  const toggle = (id: string) => setSelectValues("person", encodePick(withPersonToggled(pick, id)));
  const [editing, setEditing] = useState<string | null>(null);
  const { choices, sizeWeight } = usePortraits();
  const cover = (person: PersonCluster) =>
    fileUrl(chosenPortrait(person, choices) ?? automaticPortrait(person.chips, sizeWeight));
  const [choosing, setChoosing] = useState<PersonCluster | null>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => setChoosing(null), [epoch]);

  // Photos appearing on disk later re-fire this through the entryCount dependency.
  const indexedFor = useRef<string | null>(null);
  useEffect(() => {
    if (scope?.kind !== "folder" || status !== "loaded") return;
    const paths = localJpegPaths();
    if (paths.length === 0) return;
    const key = `${epoch}:${paths.length}`;
    if (indexedFor.current === key) return;
    indexedFor.current = key;
    void api.facesIndex(paths, epoch);
  }, [scope, status, epoch, entryCount]);

  const clusteredFor = useRef<string | null>(null);
  const partialAt = useRef(0);
  useEffect(() => {
    if (progress === null) return;
    if (progress.done < progress.total) {
      if (performance.now() - partialAt.current < PARTIAL_REFRESH_MS) return;
      partialAt.current = performance.now();
      void refreshPeople();
      return;
    }
    const key = `${epoch}:${progress.total}`;
    if (clusteredFor.current === key) return;
    clusteredFor.current = key;
    void refreshPeople();
  }, [progress, epoch]);

  if (scope?.kind !== "folder") {
    return <p className="panel-hint">People live in local folders.</p>;
  }
  if (entryCount === 0) {
    return <p className="panel-hint">No images here.</p>;
  }

  const indexing = progress !== null && progress.done < progress.total;

  async function commitName(person: PersonCluster): Promise<void> {
    const name = draft.trim();
    setEditing(null);
    if (name === (person.name ?? "")) return;
    try {
      await api.facesRename(person.id, name, PERSON_MERGE);
      if (picked(person.id)) {
        // Renaming changes the cluster id; re-point an active filter, or drop it on un-name.
        const next = name !== "" ? withPersonRenamed(pick, person.id, name) : withPersonToggled(pick, person.id);
        setSelectValues("person", encodePick(next));
      }
      await refreshPeople();
    } catch (error) {
      console.warn("naming person failed", error);
    }
  }

  function startEditing(person: PersonCluster): void {
    setDraft(person.name ?? "");
    setEditing(person.id);
  }

  return (
    <div className="people-panel">
      {choosing && <PortraitPicker person={choosing} dismiss={() => setChoosing(null)} />}
      {indexing && (
        <p className="panel-hint">
          looking for faces… {progress.done} of {progress.total} photographs
        </p>
      )}
      {!indexing && people !== null && people.length === 0 && (
        <p className="panel-hint">No faces found.</p>
      )}
      {people !== null && people.length > 0 && (
        <div className="people-grid">
          {people.map((person) =>
            editing === person.id ? (
              <div key={person.id} className="person-chip">
                <img src={cover(person)} alt={personLabel(person)} draggable={false} />
                <input
                  {...literalInput}
                  className="person-name-input"
                  value={draft}
                  autoFocus
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void commitName(person);
                    else if (e.key === "Escape") setEditing(null);
                  }}
                  onBlur={() => setEditing(null)}
                />
                <CountsRow person={person} />
              </div>
            ) : (
              <div
                key={person.id}
                className="person-card"
                onContextMenu={(event) => {
                  event.preventDefault();
                  setChoosing(person);
                }}
              >
                <button
                  className={`person-chip ${picked(person.id) ? "active" : ""}`}
                  onClick={() => toggle(person.id)}
                >
                  <img src={cover(person)} alt={personLabel(person)} draggable={false} />
                  <span
                    className="person-name"
                    title={`${personLabel(person)} — click to name. Matching names merge people.`}
                    onClick={(e) => {
                      e.stopPropagation();
                      startEditing(person);
                    }}
                  >
                    {personLabel(person)}
                  </span>
                  <CountsRow person={person} />
                </button>
                <button
                  className="portrait-edit"
                  title="Choose portrait"
                  aria-label={`Choose portrait for ${personLabel(person)}`}
                  onClick={() => setChoosing(person)}
                >
                  <IconPencil size={15} stroke={2.2} />
                </button>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
