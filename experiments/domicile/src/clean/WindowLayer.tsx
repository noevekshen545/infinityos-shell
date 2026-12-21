import type { ReactNode } from "react";
import type { LaidOutWindow, WindowState } from "./types";
import { WindowFrame } from "./WindowFrame";
import type { WindowManager } from "./useWindowManager";

type WindowLayerProps = {
  windowState: WindowState;
  laidOut: readonly LaidOutWindow[];
  manager: WindowManager;
  renderShellContent: (shellId: string | undefined) => ReactNode;
};

export const WindowLayer = ({
  windowState,
  laidOut,
  manager,
  renderShellContent,
}: WindowLayerProps) => (
  <div className="clean-windows">
    {laidOut.map((item) => {
      const { win } = item;
      return (
        <WindowFrame
          key={win.key}
          item={item}
          focused={win.key === windowState.focusedKey}
          dragging={win.key === manager.draggingKey}
          registerWindowElement={manager.registerWindowElement}
          onWindowPointerDownCapture={manager.onWindowPointerDownCapture}
          onTitlebarPointerDown={manager.onTitlebarPointerDown}
          onTitlebarDoubleClick={manager.onTitlebarDoubleClick}
          onTitlebarContextMenu={manager.onTitlebarContextMenu}
          onResizePointerDown={manager.onResizePointerDown}
          onClose={(target) => manager.closeWindow(target.key)}
          onMinimize={(target) => manager.minimizeWindow(target.key)}
          onMaximize={(target) => manager.toggleMaximize(target.key)}
        >
          {win.kind === "shell" ? (
            <div
              className="clean-shell-surface"
              tabIndex={win.resizable ? -1 : 0}
            >
              {renderShellContent(win.shellId)}
            </div>
          ) : win.kind === "browser" ? (
            <webview
              className="clean-surface clean-webview-surface"
              window={win.browserId ?? ""}
            />
          ) : (
            <app
              className="clean-surface clean-app-surface"
              app-id={win.appId ?? ""}
              aria-label={
                win.kind === "app" && win.title !== "" ? win.title : undefined
              }
              style={win.cursor !== undefined ? { cursor: win.cursor } : undefined}
            />
          )}
        </WindowFrame>
      );
    })}
  </div>
);
