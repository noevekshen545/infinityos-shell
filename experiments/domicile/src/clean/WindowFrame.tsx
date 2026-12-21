import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useCallback } from "react";
import { CloseGlyph, MinimizeGlyph, ZoomGlyph } from "./icons";
import type { CleanWindow, LaidOutWindow } from "./types";

const RESIZE_SIDES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;

export type WindowFrameProps = {
  item: LaidOutWindow;
  focused: boolean;
  dragging: boolean;
  registerWindowElement: (key: string, element: HTMLDivElement | null) => void;
  onWindowPointerDownCapture: (
    win: CleanWindow,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => void;
  onTitlebarPointerDown: (
    win: CleanWindow,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => void;
  onTitlebarDoubleClick: (win: CleanWindow) => void;
  onTitlebarContextMenu: (win: CleanWindow) => void;
  onResizePointerDown: (
    win: CleanWindow,
    side: string,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => void;
  onClose: (win: CleanWindow) => void;
  onMinimize: (win: CleanWindow) => void;
  onMaximize: (win: CleanWindow) => void;
  children: ReactNode;
};

export const WindowFrame = ({
  item,
  focused,
  dragging,
  registerWindowElement,
  onWindowPointerDownCapture,
  onTitlebarPointerDown,
  onTitlebarDoubleClick,
  onTitlebarContextMenu,
  onResizePointerDown,
  onClose,
  onMinimize,
  onMaximize,
  children,
}: WindowFrameProps) => {
  const { win } = item;
  const setRef = useCallback(
    (node: HTMLDivElement | null) => registerWindowElement(win.key, node),
    [registerWindowElement, win.key],
  );

  const classes = ["clean-window"];
  if (win.kind === "popup") classes.push("clean-popup");
  if (win.kind === "shell") {
    classes.push("clean-shell-window", `shell-${win.shellId ?? ""}`);
  }
  if (focused) classes.push("focused");
  if (win.minimized) classes.push("is-minimized");
  if (win.maximized) classes.push("is-maximized");
  if (win.urgent) classes.push("urgent");
  if (win.dialog) classes.push("is-dialog");
  if (win.kind !== "popup" && !win.resizable) classes.push("not-resizable");

  return (
    <div
      ref={setRef}
      className={classes.join(" ")}
      data-key={win.key}
      data-kind={win.kind}
      data-app-id={win.appId}
      role="dialog"
      aria-label={win.title}
      style={{
        left: `${Math.round(item.x)}px`,
        top: `${Math.round(item.y)}px`,
        width: `${Math.round(item.width)}px`,
        height: `${Math.round(item.height)}px`,
        zIndex: String(item.z),
        display: item.display,
      }}
      onPointerDownCapture={(event) => onWindowPointerDownCapture(win, event)}
    >
      {win.kind !== "popup" ? (
        <div
          className={`clean-titlebar${dragging ? " dragging" : ""}`}
          onPointerDown={(event) => onTitlebarPointerDown(win, event)}
          onDoubleClick={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest("button") !== null
            ) {
              return;
            }
            onTitlebarDoubleClick(win);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            onTitlebarContextMenu(win);
          }}
        >
          <div className="clean-traffic">
            <button
              className="clean-tl close"
              type="button"
              aria-label="Close"
              title="Close"
              onClick={(event) => {
                event.stopPropagation();
                onClose(win);
              }}
            >
              <CloseGlyph />
            </button>
            <button
              className="clean-tl min"
              type="button"
              aria-label="Minimize"
              title="Minimize"
              onClick={(event) => {
                event.stopPropagation();
                onMinimize(win);
              }}
            >
              <MinimizeGlyph />
            </button>
            <button
              className="clean-tl max"
              type="button"
              aria-label="Zoom"
              title="Zoom"
              onClick={(event) => {
                event.stopPropagation();
                onMaximize(win);
              }}
            >
              <ZoomGlyph />
            </button>
          </div>
          <span className="clean-window-title">{win.title}</span>
        </div>
      ) : null}
      <div className="clean-window-body">{children}</div>
      {win.kind !== "popup"
        ? RESIZE_SIDES.map((side) => (
            <div
              key={side}
              className={`clean-resize clean-resize-${side}`}
              data-clean-resize={side}
              aria-hidden="true"
              onPointerDown={(event) => onResizePointerDown(win, side, event)}
            />
          ))
        : null}
    </div>
  );
};
