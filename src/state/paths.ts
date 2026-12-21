/** Keep native prefixes intact when navigating up, including Windows share roots. */
export function folderCrumbs(path: string) {
  const root = path.match(/^(?:\\\\\?\\)?[A-Za-z]:[\\/]|^\\\\(?:\?\\UNC\\)?[^\\]+\\[^\\]+\\?/i)?.[0];
  const parts = root ? [{ label: root.replace(/[/\\]$/, ""), path: root }] : [];
  const offset = root?.length ?? 0;
  for (const match of path.slice(offset).matchAll(root ? /[^/\\]+/g : /[^/]+/g)) {
    const label = match[0];
    parts.push({ label, path: path.slice(0, offset + match.index + label.length) });
  }
  return parts.length ? parts : [{ label: path, path }];
}
