import { isMovie } from "../../state/media";
import { create } from "zustand";

import { api, type PersonCluster } from "../../ipc";
import { storeChannel } from "../../registry/channels";
import { isRawEntry, stackKeyOf, stackKeyOfPath } from "../../state/stacks";
import { useAppStore } from "../../state/store";
import { qualified, type Role } from "./pick";

/** Same-person cosine threshold in the ArcFace identity space, not the Similarity panel's model. */
const PERSON_SIM = 0.45;

/** Average-linkage merge threshold; see the Rust side for why centroids of different people converge. */
export const PERSON_MERGE = 0.38;

/** Faceless-photo propagation bar — the same near-identical threshold scene merging uses. */
const PERSON_PROPAGATE = 0.92;

/** Clusters below this many faces are noise, not people worth a chip. */
const MIN_FACES = 3;

interface PeopleState {
  /** Face clusters, biggest first; null until a pass has run for this folder. */
  people: PersonCluster[] | null;
  /** photo path → person ids, plus "id@role" and "@role" per detected face (see pick.ts); rebuilt whenever `people` lands. */
  byPath: Record<string, string[]>;
  /** Face-detection progress; null when idle. */
  progress: { done: number; total: number } | null;
  loaded: (people: PersonCluster[]) => void;
  setProgress: (progress: { done: number; total: number } | null) => void;
  reset: () => void;
}

export const usePeopleStore = create<PeopleState>()((set) => ({
  people: null,
  byPath: {},
  progress: null,
  loaded: (people) => {
    const sets: Record<string, Set<string>> = {};
    const add = (path: string, value: string) => (sets[path] ??= new Set()).add(value);
    for (const cluster of people) {
      // Implied photos have no face to judge a role from.
      for (const path of [...cluster.photos, ...cluster.implied]) add(path, cluster.id);
      const byRole: [Role, string[]][] = [
        ["solo", cluster.solo],
        ["group", cluster.few],
        ["background", cluster.background],
      ];
      for (const [role, paths] of byRole) {
        for (const path of paths) {
          add(path, qualified(cluster.id, role));
          add(path, qualified("", role));
        }
      }
    }
    const byPath = Object.fromEntries(Object.entries(sets).map(([path, s]) => [path, [...s]]));
    // Raws are never scanned (see localPhotoPaths); one has its sibling JPEG's people.
    const byStack = new Map(Object.entries(byPath).map(([path, ids]) => [stackKeyOfPath(path), ids]));
    for (const entry of useAppStore.getState().entries) {
      const ids = isRawEntry(entry) ? byStack.get(stackKeyOf(entry)) : undefined;
      if (ids !== undefined) byPath[entry.path] = ids;
    }
    set({ people, byPath });
  },
  setProgress: (progress) => set({ progress }),
  reset: () => set({ people: null, byPath: {}, progress: null }),
}));

/** A finished pass left standing would auto-cluster the next folder and announce "No faces found.". */
export function followScope(): void {
  let epoch = useAppStore.getState().epoch;
  useAppStore.subscribe((s) => {
    if (s.epoch === epoch) return;
    epoch = s.epoch;
    usePeopleStore.getState().reset();
  });
}

/** path → ids of the people in it; empty, never unknown. */
export const PEOPLE = storeChannel<PeopleState, string[]>(usePeopleStore, (s) => s.byPath, []);

export function localPhotoPaths(): string[] {
  const s = useAppStore.getState();
  if (s.scope?.kind !== "folder") return [];
  // Raws are skipped: sibling JPGs carry the same faces, and the negatives often fail to decode.
  return s.entries.filter((e) => !isRawEntry(e) && !isMovie(e.path)).map((e) => e.path);
}

let refreshing = false;
let rerun = false;

/** Clustering reads only photos already scanned, so it is safe mid-scan; a call during a run queues one more. */
export async function refreshPeople(): Promise<void> {
  if (refreshing) {
    rerun = true;
    return;
  }
  refreshing = true;
  try {
    do {
      rerun = false;
      await clusterPeople();
    } while (rerun);
  } finally {
    refreshing = false;
  }
}

async function clusterPeople(): Promise<void> {
  const paths = localPhotoPaths();
  if (paths.length === 0) return;
  const epoch = useAppStore.getState().epoch;
  try {
    const clusters = await api.facesPeople(paths, PERSON_SIM, PERSON_MERGE, PERSON_PROPAGATE);
    if (useAppStore.getState().epoch !== epoch) return;
    usePeopleStore.getState().loaded(clusters.filter((c) => c.photos.length >= MIN_FACES));
  } catch (error) {
    console.warn("clustering people failed", error);
  }
}
