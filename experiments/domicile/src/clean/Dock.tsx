import { BUILTIN_BY_ID } from "./content";
import { AppIcon } from "./icons";
import type { CatalogApp, ShellApp } from "./types";
import { findWindowForCatalog } from "./useWindowManager";
import type { WindowState } from "./types";

type DockProps = {
  windowState: WindowState;
  catalog: readonly CatalogApp[];
  launcherOpen: boolean;
  onOpenCursorLab: () => void;
  onOpenNotes: () => void;
  onOpenTrash: () => void;
  onToggleLauncher: () => void;
  onLaunchCatalogApp: (app: CatalogApp) => void;
  onError: (error: unknown) => void;
};

export const Dock = ({
  windowState,
  catalog,
  launcherOpen,
  onOpenCursorLab,
  onOpenNotes,
  onOpenTrash,
  onToggleLauncher,
  onLaunchCatalogApp,
  onError,
}: DockProps) => {
  const item = (
    app: ShellApp,
    running: boolean,
    onClick: () => void,
  ) => {
    const icon =
      app.kind === "builtin" ? (
        <AppIcon icon={app.icon} label={app.name} />
      ) : (
        <AppIcon icon={app.icon} label={app.name} iconUrl={app.iconUrl} />
      );
    return (
      <button
        key={app.id}
        className={`clean-dock-item${running ? " running" : ""}`}
        type="button"
        aria-label={app.name}
        title={app.name}
        data-dock-app={app.id}
        onClick={(event) => {
          event.stopPropagation();
          try {
            onClick();
          } catch (error) {
            onError(error);
          }
        }}
      >
        {icon}
        <span className="clean-dock-tip">{app.name}</span>
      </button>
    );
  };

  const cursor = BUILTIN_BY_ID.get("cursor");
  const notes = BUILTIN_BY_ID.get("notes");
  const launcher = BUILTIN_BY_ID.get("launcher");
  const trash = BUILTIN_BY_ID.get("trash");

  return (
    <div className="clean-dock-wrap">
      <div className="clean-dock" role="toolbar" aria-label="Dock">
        {cursor !== undefined
          ? item(
              cursor,
              windowState.windows.some((win) => win.key === "shell:cursor-lab"),
              onOpenCursorLab,
            )
          : null}
        {notes !== undefined
          ? item(
              notes,
              windowState.windows.some((win) => win.key === "shell:notes"),
              onOpenNotes,
            )
          : null}
        {catalog.slice(0, 10).map((app) =>
          item(
            app,
            findWindowForCatalog(windowState.windows, app) !== undefined,
            () => onLaunchCatalogApp(app),
          ),
        )}
        {launcher !== undefined
          ? item(launcher, launcherOpen, onToggleLauncher)
          : null}
        <div className="clean-dock-sep" aria-hidden="true" />
        {trash !== undefined ? item(trash, false, onOpenTrash) : null}
      </div>
    </div>
  );
};
