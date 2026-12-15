import { literalInput } from "../literalInput";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  executeCommand,
  getCommand,
  searchCommands,
  type Command,
  type CommandContext,
} from "../../registry/commands";
import { chordsForCommand, formatChord } from "../../registry/keybindings";
import { useAppStore } from "../../state/store";

export function CommandPalette() {
  const paletteOpen = useAppStore((s) => s.paletteOpen);
  const palettePrompt = useAppStore((s) => s.palettePrompt);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  /** Command waiting for its text argument; the input switches to arg mode. */
  const [pending, setPending] = useState<Command | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const ctx: CommandContext = useMemo(() => ({ store: useAppStore }), []);
  const results = useMemo(
    () =>
      paletteOpen && !pending
        ? searchCommands(query, ctx).filter((c) => c.id !== "palette.open")
        : [],
    [paletteOpen, pending, query, ctx],
  );

  useEffect(() => {
    if (paletteOpen) {
      setQuery("");
      setCursor(0);
      // promptCommand() opens straight into a command's argument input.
      setPending(palettePrompt ? (getCommand(palettePrompt) ?? null) : null);
      inputRef.current?.focus();
    }
  }, [paletteOpen, palettePrompt]);

  const suggest = useMemo(
    () => (paletteOpen ? pending?.input?.suggestions?.() : undefined),
    [paletteOpen, pending],
  );
  const options = useMemo(() => suggest?.(query) ?? [], [suggest, query]);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.children[cursor]?.scrollIntoView({ block: "nearest" });
  }, [cursor, query, pending]);

  if (!paletteOpen) return null;

  const run = (command: Command) => {
    if (command.input) {
      setCursor(0);
      setPending(command);
      setQuery("");
      inputRef.current?.focus();
      return;
    }
    setPaletteOpen(false);
    executeCommand(command.id, ctx);
  };

  const runPending = (value: string) => {
    if (!pending || !value) return;
    setPaletteOpen(false);
    executeCommand(pending.id, ctx, value);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      if (pending) {
        setCursor(0);
        setPending(null);
        setQuery("");
      } else setPaletteOpen(false);
    } else if (e.key === "Enter" && pending) {
      runPending(options[cursor]?.value ?? query.trim());
    } else if (e.key === "ArrowDown") {
      const count = pending ? options.length : results.length;
      setCursor((c) => Math.max(0, Math.min(count - 1, c + 1)));
    } else if (e.key === "ArrowUp") setCursor((c) => Math.max(0, c - 1));
    else if (e.key === "Enter") {
      const chosen = results[cursor];
      if (chosen) run(chosen);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className="palette-backdrop" onClick={() => setPaletteOpen(false)}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <div className="palette-input">
          {pending && <span className="palette-pending">{pending.title}</span>}
          <input
            {...literalInput}
            ref={inputRef}
            value={query}
            placeholder={pending ? pending.input?.placeholder : "Type a command…"}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        {options.length > 0 && (
          <ul ref={list}>
            {options.map(({ value, create }, i) => (
              <li
                key={value}
                className={i === cursor ? "active" : ""}
                onMouseEnter={() => setCursor(i)}
                onClick={() => runPending(value)}
              >
                <span>{value}</span>
                {create && <span className="palette-chords">Create new</span>}
              </li>
            ))}
          </ul>
        )}
        {!pending && (
          <ul ref={list}>
            {results.map((command, i) => (
              <li
                key={command.id}
                className={i === cursor ? "active" : ""}
                onMouseEnter={() => setCursor(i)}
                onClick={() => run(command)}
              >
                <span>{command.title}</span>
                <span className="palette-chords">
                  {chordsForCommand(command.id).map(formatChord).join(" ")}
                </span>
              </li>
            ))}
            {results.length === 0 && <li className="palette-empty">No matching commands</li>}
          </ul>
        )}
      </div>
    </div>
  );
}
