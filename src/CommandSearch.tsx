import { useLayoutEffect, useState, useRef } from "react";
import { Search } from "lucide-react";
import { matchingCommands } from "./commands.ts";
type Action = { name: string; shortcut?: string; disabled?: boolean };
export function CommandSearch<T extends Action>({
  commands,
  run,
}: {
  commands: T[];
  run: (c: T) => void;
}) {
  const [query, setQuery] = useState("");
  const [active, select] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const rows = matchingCommands(commands, query);
  const i =
    active < rows.length && !rows[active]?.disabled
      ? active
      : rows.findIndex((c) => !c.disabled);
  function move(d: number) {
    if (!rows.length || i < 0) return;
    let n = i;
    do {
      n = (n + d + rows.length) % rows.length;
    } while (rows[n].disabled);
    select(n);
  }
  useLayoutEffect(() => {
    list.current?.children[i]?.scrollIntoView({ block: "nearest" });
  }, [query, i]);
  return (
    <div className="command-search">
      <label>
        <Search />
        <input
          autoFocus
          role="combobox"
          aria-label="Find a command"
          aria-controls="command-list"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-activedescendant={i >= 0 ? "command-" + i : undefined}
          placeholder="Try stress, move, 3D print or drone…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            select(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              move(e.key === "ArrowDown" ? 1 : -1);
            }
            if (e.key === "Enter" && i >= 0) {
              e.preventDefault();
              run(rows[i]);
            }
          }}
        />
      </label>
      <div
        ref={list}
        role="listbox"
        id="command-list"
        aria-label="Matching commands"
      >
        {rows.map((c, n) => (
          <button
            key={c.name}
            id={"command-" + n}
            role="option"
            tabIndex={-1}
            aria-selected={i === n}
            disabled={c.disabled}
            onClick={() => run(c)}
          >
            {c.name}
            <small>{c.shortcut}</small>
          </button>
        ))}
      </div>
      {!rows.length && (
        <p role="status">
          No matching command. Try a tool name or a shorter phrase.
        </p>
      )}
      <div className="command-keys">↑ ↓ Choose · Enter Run · Esc Close</div>
    </div>
  );
}
