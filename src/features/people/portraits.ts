import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { PersonCluster, Portrait } from "../../ipc";

// A cached crop follows its face across renames and regrouping. Person numbers don't.
type Choices = Record<string, number>;

export function chosenPortrait(person: Pick<PersonCluster, "chips">, choices: Choices): string | null {
  let best: string | null = null;
  let latest = 0;
  for (const { crop } of person.chips) {
    const timestamp = choices[crop] ?? 0;
    if (timestamp > latest) {
      latest = timestamp;
      best = crop;
    }
  }
  return best;
}

export function withPortrait(choices: Choices, person: Pick<PersonCluster, "chips">, crop: string | null): Choices {
  const members = new Set(person.chips.map((chip) => chip.crop));
  const next = Object.fromEntries(Object.entries(choices).filter(([path]) => !members.has(path)));
  if (crop !== null) next[crop] = Date.now();
  return next;
}

// Foreground faces always win over bystanders. Break ties consistently across rescans.
export function automaticPortrait(chips: Portrait[], sizeWeight: number): string {
  let best: Portrait | undefined;
  let bestScore = -Infinity;
  for (const chip of chips) {
    const score = chip.likeness * (100 - sizeWeight) + chip.size * sizeWeight;
    if (!best || (chip.background !== best.background
      ? !chip.background
      : score > bestScore || (score === bestScore && chip.crop < best.crop))) {
      best = chip;
      bestScore = score;
    }
  }
  return best?.crop ?? "";
}

export const usePortraits = create<{ choices: Choices; sizeWeight: number }>()(
  persist(() => ({ choices: {}, sizeWeight: 0 }), { name: "imgvwr.portraits" }),
);
