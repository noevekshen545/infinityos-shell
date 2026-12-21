import type { PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { CURSOR_TILES } from "./content";
import { useDomicile } from "./domicile-react";

type PointerPositionApi = {
  position?: () => Promise<{ x: number; y: number } | undefined>;
};

const readPointerApi = (domicile: unknown): PointerPositionApi | undefined => {
  try {
    const pointer = (domicile as { pointer?: PointerPositionApi }).pointer;
    return typeof pointer?.position === "function" ? pointer : undefined;
  } catch {
    return undefined;
  }
};

/** Best-effort readout of the compositor's pointer position. */
const useEnginePointer = (): string => {
  const domicile = useDomicile();
  const [text, setText] = useState(() =>
    readPointerApi(domicile) === undefined ? "engine: unavailable" : "engine: —",
  );

  useEffect(() => {
    const pointer = readPointerApi(domicile);
    if (pointer === undefined) {
      setText("engine: unavailable");
      return undefined;
    }
    let cancelled = false;
    const refresh = async (): Promise<void> => {
      try {
        const at = await pointer.position?.();
        if (cancelled) return;
        if (at === undefined || at === null) {
          setText("engine: off desk");
        } else {
          setText(`engine: x ${Math.round(at.x)} · y ${Math.round(at.y)}`);
        }
      } catch {
        if (!cancelled) setText("engine: unavailable");
      }
    };
    void refresh();
    const timer = globalThis.setInterval(() => {
      void refresh();
    }, 1000);
    return () => {
      cancelled = true;
      globalThis.clearInterval(timer);
    };
  }, [domicile]);

  return text;
};

type PuckDrag = {
  startX: number;
  startY: number;
  dx: number;
  dy: number;
};

export const CursorLab = () => {
  const engineText = useEnginePointer();
  const labRef = useRef<HTMLDivElement | null>(null);
  const [coord, setCoord] = useState("x — · y —");
  const [shape, setShape] = useState("cursor: default");
  const [target, setTarget] = useState("target: desktop");
  const [drag, setDrag] = useState<PuckDrag | null>(null);
  const dragging = drag !== null;

  const moveReadout = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const lab = labRef.current;
    const targetEl =
      event.target instanceof Element ? event.target : lab;
    let cursor = "default";
    if (targetEl !== null) {
      try {
        const computed = globalThis.getComputedStyle(targetEl).cursor;
        if (computed !== "") cursor = computed;
      } catch {
        // Ignore style reads in test DOMs.
      }
    }
    setCoord(`x ${Math.round(event.clientX)} · y ${Math.round(event.clientY)}`);
    setShape(`cursor: ${cursor.replace(/^url\(.*?\),\s*/, "")}`);
    const tile = targetEl?.closest(".clean-lab-tile");
    const tileName = tile?.querySelector(".clean-lab-tile-name")?.textContent;
    setTarget(
      `target: ${tileName ?? (targetEl?.tagName.toLowerCase() ?? "desktop")}`,
    );
  };

  useEffect(() => {
    if (!dragging) return undefined;
    const move = (event: PointerEvent): void => {
      setDrag((current) =>
        current === null
          ? current
          : {
              ...current,
              dx: event.clientX - current.startX,
              dy: event.clientY - current.startY,
            },
      );
    };
    const up = (): void => setDrag(null);
    document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, [dragging]);

  return (
    <div
      ref={labRef}
      className="clean-lab"
      onPointerMove={moveReadout}
      onPointerDown={moveReadout}
    >
      <div className="clean-lab-head">
        <div>
          <h1>Cursor Lab</h1>
          <p>
            Hover each tile or control to test the native cursor shape. No
            custom cursor images are used.
          </p>
        </div>
        <span className="clean-pill">native cursor</span>
      </div>

      <div className="clean-lab-grid">
        {CURSOR_TILES.map((tile) => (
          <div
            key={tile.cls}
            className={`clean-lab-tile ${tile.cls}`}
            tabIndex={0}
            role="button"
            aria-label={`${tile.name} cursor`}
          >
            <span className="clean-lab-tile-name">{tile.name}</span>
            <span className="clean-lab-tile-hint">{tile.hint}</span>
          </div>
        ))}
      </div>

      <div className="clean-lab-columns">
        <div className="clean-lab-card">
          <h2>Text &amp; selection</h2>
          <input
            className="clean-input"
            type="text"
            placeholder="I-beam test — type or select text here"
            spellCheck={false}
            autoComplete="off"
            data-clean-autofocus="true"
          />
          <textarea
            className="clean-textarea"
            rows={2}
            spellCheck={false}
            placeholder="Drag to select text with the I-beam cursor…"
            defaultValue="InfinityOS Clean Shell — cursor isolation build."
          />
        </div>
        <div className="clean-lab-card">
          <h2>Drag &amp; resize</h2>
          <div className="clean-lab-puck-zone">
            <div
              className={`clean-puck ${dragging ? "dragging" : "cursor-grab"}`}
              tabIndex={0}
              aria-label="Draggable cursor test puck"
              style={
                drag === null
                  ? undefined
                  : {
                      transform: `translate(${drag.dx}px, ${drag.dy}px) scale(1.03)`,
                    }
              }
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  // Capture is best-effort.
                }
                setDrag({
                  startX: event.clientX,
                  startY: event.clientY,
                  dx: 0,
                  dy: 0,
                });
              }}
            >
              grab me
            </div>
          </div>
          <p className="clean-lab-muted">
            grab → grabbing; drag the window edge for resize cursors
          </p>
        </div>
      </div>

      <div className="clean-lab-footer">
        <span className="clean-lab-readout">{coord}</span>
        <span className="clean-lab-readout">{shape}</span>
        <span className="clean-lab-readout">{target}</span>
        <span className="clean-lab-readout" data-clean-engine-pointer="true">
          {engineText}
        </span>
      </div>
    </div>
  );
};
