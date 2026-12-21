import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { AppIcon, SearchIcon } from "./icons";
import type { ShellApp } from "./types";

type LauncherProps = {
  open: boolean;
  query: string;
  items: readonly ShellApp[];
  selection: number;
  onQueryChange: (query: string) => void;
  onSelectionChange: (index: number) => void;
  onLaunch: (app: ShellApp) => void;
  onClose: () => void;
};

export const Launcher = ({
  open,
  query,
  items,
  selection,
  onQueryChange,
  onSelectionChange,
  onLaunch,
  onClose,
}: LauncherProps) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const input = inputRef.current;
    if (input === null) return;
    try {
      input.focus({ preventScroll: true });
    } catch {
      try {
        input.focus();
      } catch {
        // Focus is best-effort in test DOMs.
      }
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const row = resultsRef.current?.querySelector<HTMLElement>(
      `[data-launcher-index="${selection}"]`,
    );
    if (row !== undefined && row !== null && typeof row.scrollIntoView === "function") {
      try {
        row.scrollIntoView({ block: "nearest" });
      } catch {
        // Ignore scroll support differences.
      }
    }
  }, [open, selection, items.length]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length === 0) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      onSelectionChange((selection + delta + items.length) % items.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const app = items[selection];
      if (app !== undefined) onLaunch(app);
    }
  };

  const handleInput = (value: string): void => {
    if (value === query) return;
    onQueryChange(value);
  };

  return (
    <div
      className={`clean-launcher${open ? " open" : ""}`}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="clean-spotlight"
        role="dialog"
        aria-label="Launcher"
      >
        <div className="clean-spotlight-row">
          <span className="clean-spotlight-icon" aria-hidden="true">
            <SearchIcon />
          </span>
          <input
            ref={inputRef}
            className="clean-spotlight-input"
            type="search"
            placeholder="Search applications and commands"
            aria-label="Search applications"
            spellCheck={false}
            autoComplete="off"
            value={query}
            onChange={(event) => handleInput(event.currentTarget.value)}
            onInput={(event) => handleInput(event.currentTarget.value)}
            onKeyDown={handleKeyDown}
          />
        </div>
        <div
          ref={resultsRef}
          className="clean-launcher-results"
          role="listbox"
        >
          {items.length === 0 ? (
            <div className="clean-launcher-empty">
              No results for “{query.trim()}”
            </div>
          ) : (
            items.map((app, index) => {
              const selected = index === selection;
              return (
                <button
                  key={`${app.kind}:${app.id}`}
                  className={`clean-launcher-item${selected ? " selected" : ""}`}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-launcher-index={String(index)}
                  onPointerEnter={() => {
                    if (selection !== index) onSelectionChange(index);
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    onLaunch(app);
                  }}
                >
                  <AppIcon
                    icon={app.icon}
                    label={app.name}
                    iconUrl={app.kind === "catalog" ? app.iconUrl : undefined}
                    extraClass="clean-launcher-icon"
                  />
                  <span className="clean-launcher-text">
                    <strong>{app.name}</strong>
                    <span>{app.comment}</span>
                  </span>
                  <span className="clean-launcher-kind">
                    {app.kind === "builtin" ? "Shell" : "Application"}
                  </span>
                </button>
              );
            })
          )}
        </div>
        <div className="clean-spotlight-footer">
          <span>↑↓ Select</span>
          <span>↵ Open</span>
          <span>esc Close</span>
        </div>
      </div>
    </div>
  );
};
