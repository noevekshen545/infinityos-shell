import {
  BatteryIcon,
  ControlIcon,
  LogoIcon,
  SearchIcon,
  WifiIcon,
} from "./icons";
import type { MenuDef } from "./types";

type MenuBarProps = {
  menus: readonly MenuDef[];
  activeMenu: string | null;
  onMenuToggle: (id: string | null) => void;
  onToggleTheme: () => void;
  onToggleLauncher: () => void;
  onMenuError: (error: unknown) => void;
  clockText: string;
};

export const MenuBar = ({
  menus,
  activeMenu,
  onMenuToggle,
  onToggleTheme,
  onToggleLauncher,
  onMenuError,
  clockText,
}: MenuBarProps) => (
  <header className="clean-panel" aria-label="Menu bar">
    <div className="clean-panel-left">
      {menus.map((def) => {
        const open = activeMenu === def.id;
        const classes = ["clean-menu-button"];
        if (def.id === "logo") classes.push("clean-logo");
        if (def.id === "app") classes.push("app-name");
        if (open) classes.push("open");
        return (
          <div className="clean-menu-anchor" key={def.id}>
            <button
              className={classes.join(" ")}
              type="button"
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label={def.logo === true ? "InfinityOS menu" : undefined}
              onClick={(event) => {
                event.stopPropagation();
                onMenuToggle(activeMenu === def.id ? null : def.id);
              }}
              onPointerEnter={() => {
                if (activeMenu !== null && activeMenu !== def.id) {
                  onMenuToggle(def.id);
                }
              }}
            >
              {def.logo === true ? <LogoIcon /> : def.label}
            </button>
            {open ? (
              <div className="clean-menu" role="menu">
                {def.items.map((entry, index) =>
                  "separator" in entry ? (
                    <div
                      className="clean-menu-sep"
                      role="separator"
                      key={`sep-${index}`}
                    />
                  ) : (
                    <button
                      className="clean-menu-item"
                      type="button"
                      role="menuitem"
                      key={`${entry.label}-${index}`}
                      disabled={entry.disabled === true}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (entry.disabled === true) return;
                        onMenuToggle(null);
                        try {
                          entry.action?.();
                        } catch (error) {
                          onMenuError(error);
                        }
                      }}
                    >
                      <span>{entry.label}</span>
                      {entry.shortcut === undefined ? null : (
                        <span className="clean-menu-shortcut">
                          {entry.shortcut}
                        </span>
                      )}
                    </button>
                  ),
                )}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
    <div className="clean-panel-right">
      <button
        className="clean-status-button clean-status-action"
        type="button"
        aria-label="Open Launcher"
        title="Search (⌘Space)"
        onClick={(event) => {
          event.stopPropagation();
          onToggleLauncher();
        }}
      >
        <SearchIcon />
      </button>
      <span className="clean-status-button" aria-label="Wi-Fi">
        <WifiIcon />
      </span>
      <span
        className="clean-status-button clean-battery"
        aria-label="Battery 100%"
      >
        <span className="clean-status-svg">
          <BatteryIcon />
        </span>
        <span>100%</span>
      </span>
      <button
        className="clean-status-button clean-status-action"
        type="button"
        aria-label="Toggle appearance"
        title="Toggle appearance"
        onClick={(event) => {
          event.stopPropagation();
          onToggleTheme();
        }}
      >
        <ControlIcon />
      </button>
      <button
        className="clean-status-button clean-clock"
        type="button"
        aria-label="Date and time"
        onClick={(event) => {
          event.stopPropagation();
          onMenuToggle(null);
          onToggleLauncher();
        }}
      >
        {clockText}
      </button>
    </div>
  </header>
);
