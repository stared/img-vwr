import type { FileEntry, ImageLabels } from "../../ipc";

export function collectionTags(entries: Pick<FileEntry, "path">[], labels: Record<string, ImageLabels>) {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const tag of labels[entry.path]?.tags ?? []) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.keys()].sort(
    (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b),
  );
}

/** Preserve the original order within each match group. */
export function matchingTags(tags: string[], draft: string) {
  const query = draft.trim().toLowerCase();
  if (!query) return tags;
  const exact: string[] = [];
  const prefixes: string[] = [];
  const other: string[] = [];
  for (const tag of tags) {
    const name = tag.toLowerCase();
    if (name === query) exact.push(tag);
    else if (name.startsWith(query)) prefixes.push(tag);
    else if (name.includes(query)) other.push(tag);
  }
  return [...exact, ...prefixes, ...other];
}

export function tagSuggestions(tags: string[], query: string) {
  const matches = matchingTags(tags, query);
  const draft = query.trim();
  const rows = matches.map((value) => ({ value, create: false }));
  // Keep the literal input available even when it prefixes a longer tag.
  if (draft && !matches.includes(draft)) rows.splice(1, 0, { value: draft, create: true });
  return rows;
}
