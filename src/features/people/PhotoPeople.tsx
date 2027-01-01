import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { fileUrl, type PersonCluster } from "../../ipc";
import { selectClause } from "../../state/query";
import { isMovie } from "../../state/media";
import { isRawEntry, siblingsOf } from "../../state/stacks";
import { showsSidebar, useAppStore, useSelectedEntry } from "../../state/store";
import { personLabel } from "./PeoplePanel";
import { decodePick, encodePick, qualified, ROLES, withPersonToggled } from "./pick";
import { automaticPortrait, chosenPortrait, usePortraits } from "./portraits";
import { usePeopleStore } from "./store";

export function PhotoPeople() {
  const entry = useSelectedEntry();
  const entries = useAppStore((s) => s.entries);
  if (!entry) return null;
  // Faces are only looked for in finished files; a raw's are those of the JPEG beside it.
  const scanned = isRawEntry(entry)
    ? siblingsOf(entries, entry).find((e) => !isRawEntry(e)) ?? entry
    : entry;
  return <div key={entry.path} className="photo-people"><Names path={scanned.path} /></div>;
}

function Names({ path }: { path: string }) {
  const people = usePeopleStore((s) => s.people);
  const values = usePeopleStore((s) => s.byPath[path]);
  const scanning = usePeopleStore((s) => !!s.progress && s.progress.done < s.progress.total);
  const entries = useAppStore((s) => s.entries);
  const leftOpen = useAppStore((s) => showsSidebar(s) && s.activePanelId === "people");
  const clause = useAppStore((s) => selectClause(s.query, "person"));
  const setValues = useAppStore((s) => s.setSelectValues);
  const pick = decodePick(clause?.values ?? null);
  const [preview, setPreview] = useState<{ id: string; rect: DOMRect } | null>(null);

  useEffect(() => {
    if (!preview) return;
    const hide = () => setPreview(null);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [preview]);

  if (!people && entries.every((e) => isRawEntry(e) || isMovie(e.path))) return "No supported photos to scan";
  if (!people && !leftOpen && !scanning) {
    return <button onClick={() => useAppStore.getState().setActivePanel("people")}>Open People to find faces</button>;
  }
  if (!people || !values) return scanning || !people ? "Looking for faces…" : "No matches";

  return (
    <>
      {people.filter((person) => values.includes(person.id)).map((person) => {
        const { id } = person;
        const picked = pick.who !== "any" && pick.who.includes(id);
        // Only a detected face has a role. Similar shots can also imply a match.
        const inferred = !ROLES.some((role) => values.includes(qualified(id, role)));
        const label = personLabel(person);
        const action = picked ? "Remove from" : "Add to";
        const show = (button: HTMLElement) => {
          // Leave both lines of names free to hover.
          const list = button.parentElement ?? button;
          setPreview({ id, rect: list.getBoundingClientRect() });
        };
        return (
          <button
            key={id}
            aria-pressed={picked}
            aria-label={label + (inferred ? " (inferred)" : "")}
            aria-description={action + (clause?.negate ? " exclusion filter" : " People filter")}
            onMouseEnter={(e) => show(e.currentTarget)}
            onMouseLeave={() => setPreview(null)}
            onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) show(e.currentTarget); }}
            onBlur={() => setPreview(null)}
            onClick={() => setValues("person", encodePick(withPersonToggled(pick, id)))}
          >
            <span aria-hidden>{picked ? "✓" : clause?.negate ? "−" : "+"}</span>
            <span>{label}</span>{inferred && "?"}
            {preview?.id === id && <Preview person={person} rect={preview.rect} inferred={inferred} />}
          </button>
        );
      })}
    </>
  );
}

function Preview({ person, rect, inferred }: { person: PersonCluster; rect: DOMRect; inferred: boolean }) {
  const { choices, sizeWeight } = usePortraits();
  const crop = chosenPortrait(person, choices) ?? automaticPortrait(person.chips, sizeWeight);
  if (!crop) return null;
  const left = Math.max(6, Math.min(rect.left, window.innerWidth - 154));
  const vertical = rect.top > window.innerHeight - rect.bottom
    ? { bottom: window.innerHeight - rect.top + 6 }
    : { top: rect.bottom + 6 };
  return createPortal(
    <div className="photo-person-preview" style={{ left, ...vertical }} aria-hidden>
      <img src={fileUrl(crop)} alt="" />
      {personLabel(person)}
      {inferred && <small>Inferred from a similar photo</small>}
    </div>,
    document.body,
  );
}
