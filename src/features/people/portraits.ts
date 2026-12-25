import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { PersonCluster } from "../../ipc";

// A cached crop follows its face across renames and regrouping. Person numbers don't.
type Choices = Record<string, number>;

export function chosenPortrait(person: Pick<PersonCluster, "chips">, choices: Choices): string | null {
  let best: string | null = null;
  let latest = 0;
  for (const crop of person.chips) {
    const timestamp = choices[crop] ?? 0;
    if (timestamp > latest) {
      latest = timestamp;
      best = crop;
    }
  }
  return best;
}

export function withPortrait(choices: Choices, person: Pick<PersonCluster, "chips">, crop: string | null): Choices {
  const members = new Set(person.chips);
  const next = Object.fromEntries(Object.entries(choices).filter(([path]) => !members.has(path)));
  if (crop !== null) next[crop] = Date.now();
  return next;
}

export const usePortraits = create<{ choices: Choices }>()(
  persist(() => ({ choices: {} }), { name: "imgvwr.portraits" }),
);
