import type { Domicile } from "@domicile-desktop/sdk/shell";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  centeredBox,
  clamp,
  fitBox,
  layoutWindows,
  MIN_HEIGHT,
  MIN_WIDTH,
  readBrowserWindows,
  readClientWindows,
  TITLEBAR_HEIGHT,
  workArea,
} from "./geometry";
import type {
  BrowserWindow,
  CatalogApp,
  CleanWindow,
  ClientWindow,
  Rect,
  WindowState,
} from "./types";

export type ShellWindowId = "cursor-lab" | "notes" | "about" | "trash";

type ShellWindowOptions = {
  title: string;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  resizable?: boolean;
};

const SHELL_WINDOW_OPTIONS: Record<ShellWindowId, ShellWindowOptions> = {
  "cursor-lab": {
    title: "Cursor Lab",
    width: 760,
    height: 580,
    minWidth: 520,
    minHeight: 360,
  },
  notes: {
    title: "Notes",
    width: 640,
    height: 540,
    minWidth: 360,
    minHeight: 260,
  },
  about: {
    title: "About This InfinityOS",
    width: 430,
    height: 380,
    minWidth: 400,
    minHeight: 360,
    resizable: false,
  },
  trash: {
    title: "Trash",
    width: 460,
    height: 360,
    minWidth: 380,
    minHeight: 300,
  },
};

type CascadeRef = { current: number };
type ZCounterRef = { current: number };
type BoundsEntry = { lastBounds: string; reportZero: boolean };
type BoundsRef = { current: Map<string, BoundsEntry> };

const createAppWindow = (
  source: ClientWindow,
  domicile: Domicile,
  cascade: CascadeRef,
  zCounter: ZCounterRef,
): CleanWindow => {
  const area = workArea(domicile);
  const sourceWidth = typeof source.width === "number" ? source.width : 0;
  const sourceHeight = typeof source.height === "number" ? source.height : 0;
  const width = clamp(
    sourceWidth > 120 ? Math.round(sourceWidth) : 920,
    MIN_WIDTH,
    area.width,
  );
  const height = clamp(
    sourceHeight > 120 ? Math.round(sourceHeight) : 620,
    MIN_HEIGHT,
    area.height,
  );
  const offset = (cascade.current++ % 8) * 26;
  const box = fitBox(domicile, {
    x: area.x + (area.width - width) / 2 + offset,
    y: area.y + (area.height - height) / 2 + offset,
    width,
    height,
  });
  return {
    key: `app:${source.appId}`,
    kind: "app",
    appId: source.appId,
    title: source.title || "Application",
    desktopId: source.desktopId ?? "",
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    popupX: 0,
    popupY: 0,
    minWidth: Math.max(
      MIN_WIDTH,
      typeof source.minWidth === "number" ? source.minWidth : 0,
    ),
    minHeight: Math.max(
      MIN_HEIGHT,
      typeof source.minHeight === "number" ? source.minHeight : 0,
    ),
    ...(typeof source.maxWidth === "number" ? { maxWidth: source.maxWidth } : {}),
    ...(typeof source.maxHeight === "number" ? { maxHeight: source.maxHeight } : {}),
    minimized: false,
    maximized: false,
    dialog: source.dialog === true,
    urgent: source.urgent === true,
    ...(cleanClientCursor(source) !== undefined
      ? { cursor: cleanClientCursor(source) }
      : {}),
    resizable: true,
    z: ++zCounter.current,
    pendingClose: false,
  };
};

const cleanClientCursor = (source: ClientWindow): string | undefined => {
  if (source.cursorImage !== null && source.cursorImage !== undefined) return undefined;
  const cursor = source.cursor;
  if (typeof cursor !== "string" || cursor === "none") return undefined;
  return /^[a-z-]+$/.test(cursor) ? cursor : undefined;
};

const createPopupWindow = (
  source: ClientWindow,
  zCounter: ZCounterRef,
): CleanWindow => {
  const width = Math.max(
    1,
    Math.round(typeof source.width === "number" ? source.width : 1),
  );
  const height = Math.max(
    1,
    Math.round(typeof source.height === "number" ? source.height : 1),
  );
  return {
    key: `popup:${source.appId}`,
    kind: "popup",
    appId: source.appId,
    title: source.title || "",
    desktopId: source.desktopId ?? "",
    x: 0,
    y: 0,
    width,
    height,
    popupX: source.x ?? 0,
    popupY: source.y ?? 0,
    minWidth: 1,
    minHeight: 1,
    minimized: false,
    maximized: false,
    dialog: true,
    urgent: source.urgent === true,
    ...(cleanClientCursor(source) !== undefined
      ? { cursor: cleanClientCursor(source) }
      : {}),
    resizable: false,
    z: ++zCounter.current,
    pendingClose: false,
  };
};

const createBrowserWindow = (
  source: BrowserWindow,
  domicile: Domicile,
  cascade: CascadeRef,
  zCounter: ZCounterRef,
): CleanWindow => {
  const area = workArea(domicile);
  const width = clamp(Math.round(area.width * 0.7), 480, area.width);
  const height = clamp(Math.round(area.height * 0.72), 320, area.height);
  const offset = (cascade.current++ % 8) * 26;
  const box = centeredBox(domicile, width, height, offset);
  return {
    key: `browser:${source.id}`,
    kind: "browser",
    browserId: source.id,
    title: source.title || source.url || "Browser",
    desktopId: "browser",
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    popupX: 0,
    popupY: 0,
    minWidth: 420,
    minHeight: 280,
    minimized: false,
    maximized: false,
    dialog: false,
    urgent: false,
    resizable: true,
    z: ++zCounter.current,
    pendingClose: false,
  };
};

const createShellWindow = (
  shellId: ShellWindowId,
  domicile: Domicile,
  cascade: CascadeRef,
  zCounter: ZCounterRef,
): CleanWindow => {
  const options = SHELL_WINDOW_OPTIONS[shellId];
  const box = centeredBox(
    domicile,
    options.width,
    options.height,
    (cascade.current++ % 6) * 18,
  );
  return {
    key: `shell:${shellId}`,
    kind: "shell",
    shellId,
    title: options.title,
    desktopId: `clean-${shellId}`,
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    popupX: 0,
    popupY: 0,
    minWidth: Math.max(280, options.minWidth),
    minHeight: Math.max(200, options.minHeight),
    minimized: false,
    maximized: false,
    dialog: false,
    urgent: false,
    resizable: options.resizable !== false,
    z: ++zCounter.current,
    pendingClose: false,
  };
};

const reconcileState = (
  prev: WindowState,
  domicile: Domicile,
  cascade: CascadeRef,
  zCounter: ZCounterRef,
  boundsRef: BoundsRef,
): WindowState => {
  const list = readClientWindows(domicile);
  const topLevels = list.filter((window) => window.parent === undefined);
  const popups = list.filter((window) => window.parent !== undefined);
  const nextWindows = [...prev.windows];
  const indexByKey = new Map<string, number>(
    nextWindows.map((win, index) => [win.key, index] as const),
  );
  const seen = new Set<string>();
  let changed = false;
  let focusedKey = prev.focusedKey;

  const replaceAt = (index: number, win: CleanWindow): void => {
    nextWindows[index] = win;
    changed = true;
  };

  for (const source of topLevels) {
    const key = `app:${source.appId}`;
    seen.add(key);
    const index = indexByKey.get(key);
    if (index === undefined) {
      const win = createAppWindow(source, domicile, cascade, zCounter);
      nextWindows.push(win);
      indexByKey.set(key, nextWindows.length - 1);
      changed = true;
      if (focusedKey === undefined) focusedKey = key;
      continue;
    }
    const known = nextWindows[index];
    if (known === undefined) continue;
    const patch: Partial<CleanWindow> = {};
    const title = source.title || known.title;
    if (title !== known.title) patch.title = title;
    const desktopId = source.desktopId ?? known.desktopId;
    if (desktopId !== known.desktopId) patch.desktopId = desktopId;
    const urgent = source.urgent === true;
    if (urgent !== known.urgent) patch.urgent = urgent;
    const dialog = source.dialog === true;
    if (dialog !== known.dialog) patch.dialog = dialog;
    const cursor = cleanClientCursor(source);
    if (cursor !== known.cursor) patch.cursor = cursor;
    if (known.pendingClose) patch.pendingClose = false;
    if (typeof source.minWidth === "number") {
      const minWidth = Math.max(MIN_WIDTH, source.minWidth);
      if (minWidth !== known.minWidth) patch.minWidth = minWidth;
    }
    if (typeof source.minHeight === "number") {
      const minHeight = Math.max(MIN_HEIGHT, source.minHeight);
      if (minHeight !== known.minHeight) patch.minHeight = minHeight;
    }
    if (typeof source.maxWidth === "number" && source.maxWidth !== known.maxWidth) {
      patch.maxWidth = source.maxWidth;
    }
    if (typeof source.maxHeight === "number" && source.maxHeight !== known.maxHeight) {
      patch.maxHeight = source.maxHeight;
    }
    if (Object.keys(patch).length > 0) {
      replaceAt(index, { ...known, ...patch });
    }
  }

  for (const source of popups) {
    const key = `popup:${source.appId}`;
    seen.add(key);
    const index = indexByKey.get(key);
    if (index === undefined) {
      const win = createPopupWindow(source, zCounter);
      nextWindows.push(win);
      indexByKey.set(key, nextWindows.length - 1);
      changed = true;
      continue;
    }
    const known = nextWindows[index];
    if (known === undefined) continue;
    const popupX = source.x ?? known.popupX;
    const popupY = source.y ?? known.popupY;
    const width = Math.max(
      1,
      Math.round(typeof source.width === "number" ? source.width : 1),
    );
    const height = Math.max(
      1,
      Math.round(typeof source.height === "number" ? source.height : 1),
    );
    const title = source.title || known.title;
    const cursor = cleanClientCursor(source);
    if (
      popupX !== known.popupX ||
      popupY !== known.popupY ||
      width !== known.width ||
      height !== known.height ||
      title !== known.title ||
      cursor !== known.cursor
    ) {
      replaceAt(index, { ...known, popupX, popupY, width, height, title, cursor });
    }
  }

  for (const source of readBrowserWindows(domicile)) {
    const key = `browser:${source.id}`;
    seen.add(key);
    const index = indexByKey.get(key);
    if (index === undefined) {
      const win = createBrowserWindow(source, domicile, cascade, zCounter);
      nextWindows.push(win);
      indexByKey.set(key, nextWindows.length - 1);
      changed = true;
      continue;
    }
    const known = nextWindows[index];
    if (known === undefined) continue;
    const title = source.title || source.url || known.title;
    if (title !== known.title) replaceAt(index, { ...known, title });
  }

  const kept: CleanWindow[] = [];
  for (const win of nextWindows) {
    if (win.kind !== "shell" && !seen.has(win.key)) {
      changed = true;
      boundsRef.current.delete(win.key);
      if (focusedKey === win.key) focusedKey = undefined;
      continue;
    }
    kept.push(win);
  }

  let focused: string | undefined;
  try {
    focused = domicile.windows?.focused;
  } catch {
    focused = undefined;
  }
  if (focused !== undefined) {
    const key = `app:${focused}`;
    const win = kept.find((item) => item.key === key);
    if (win !== undefined && !win.minimized) {
      if (focusedKey !== key) {
        focusedKey = key;
        changed = true;
      }
    }
  } else {
    const current =
      focusedKey === undefined
        ? undefined
        : kept.find((item) => item.key === focusedKey);
    if (current !== undefined && current.kind !== "shell") {
      focusedKey = undefined;
      changed = true;
    }
  }

  if (!changed && kept.length === prev.windows.length) return prev;
  return { windows: kept, focusedKey };
};

const createInitialState = (
  domicile: Domicile,
  cascade: CascadeRef,
  zCounter: ZCounterRef,
  boundsRef: BoundsRef,
): WindowState => {
  const reconciled = reconcileState(
    { windows: [], focusedKey: undefined },
    domicile,
    cascade,
    zCounter,
    boundsRef,
  );
  const lab = createShellWindow("cursor-lab", domicile, cascade, zCounter);
  const focusedLab: CleanWindow = { ...lab, z: ++zCounter.current };
  return {
    windows: [...reconciled.windows, focusedLab],
    focusedKey: focusedLab.key,
  };
};

const topVisibleWindow = (windows: readonly CleanWindow[]): CleanWindow | undefined =>
  windows
    .filter((win) => win.kind !== "popup" && !win.minimized)
    .sort((a, b) => b.z - a.z)[0];

export const findWindowForCatalog = (
  windows: readonly CleanWindow[],
  app: CatalogApp,
): CleanWindow | undefined => {
  const key = app.key;
  const windowClass = app.windowClass?.toLowerCase();
  for (const win of windows) {
    if (win.kind === "popup" || win.kind === "shell") continue;
    const desktop = win.desktopId.replace(/\.desktop$/i, "").toLowerCase();
    const appId = (win.appId ?? "").replace(/\.desktop$/i, "").toLowerCase();
    if (desktop === key || appId === key) return win;
    if (
      windowClass !== undefined &&
      (desktop === windowClass || appId === windowClass)
    ) {
      return win;
    }
  }
  return undefined;
};

export type WindowManager = {
  windowState: WindowState;
  draggingKey: string | null;
  registerWindowElement: (key: string, element: HTMLDivElement | null) => void;
  reconcile: () => void;
  syncFocusFromCompositor: () => void;
  focusAppWindow: (appId: string) => void;
  focusWindow: (key: string, notifyClient: boolean, focusContent: boolean) => void;
  openShellWindow: (shellId: ShellWindowId) => void;
  closeWindow: (key: string) => void;
  minimizeWindow: (key: string) => void;
  toggleMaximize: (key: string) => void;
  launchCatalogApp: (app: CatalogApp) => void;
  clearShellFocus: () => void;
  reconcileDisplays: () => void;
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
};

export const useWindowManager = (
  domicile: Domicile,
  showToast: (text: string) => void,
): WindowManager => {
  const cascadeRef: CascadeRef = useRef(0);
  const zCounterRef: ZCounterRef = useRef(10);
  const boundsRef: BoundsRef = useRef(new Map<string, BoundsEntry>());
  const windowElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const activeCleanupRef = useRef<(() => void) | null>(null);

  const [windowState, setWindowState] = useState<WindowState>(() =>
    createInitialState(domicile, cascadeRef, zCounterRef, boundsRef),
  );
  const stateRef = useRef<WindowState>(windowState);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [displayVersion, setDisplayVersion] = useState(0);
  const pendingFocusRef = useRef<string | null>(
    windowState.focusedKey?.startsWith("shell:") ? windowState.focusedKey : null,
  );

  const commit = useCallback((next: WindowState): void => {
    stateRef.current = next;
    setWindowState(next);
  }, []);

  const focusShellContent = useCallback((key: string): void => {
    const winEl = windowElsRef.current.get(key);
    const surface = winEl?.querySelector<HTMLElement>(".clean-shell-surface");
    const target = surface?.querySelector<HTMLElement>(
      "[data-clean-autofocus], input:not([type=hidden]), textarea, button",
    );
    if (target === null || target === undefined) return;
    try {
      target.focus({ preventScroll: true });
    } catch {
      try {
        target.focus();
      } catch {
        // Focus is best-effort in test DOMs.
      }
    }
  }, []);

  const registerWindowElement = useCallback(
    (key: string, element: HTMLDivElement | null): void => {
      if (element === null) windowElsRef.current.delete(key);
      else windowElsRef.current.set(key, element);
    },
    [],
  );

  const reportBounds = useCallback(
    (win: CleanWindow, laidOut: { x: number; y: number; width: number; height: number }, zero: boolean): void => {
      if (win.appId === undefined) return;
      const appId = win.appId;
      try {
        if (zero) {
          const entry = boundsRef.current.get(win.key) ?? {
            lastBounds: "",
            reportZero: false,
          };
          if (entry.reportZero) return;
          entry.reportZero = true;
          entry.lastBounds = "0";
          boundsRef.current.set(win.key, entry);
          domicile.windows.setBounds(appId, { x: 0, y: 0, width: 0, height: 0 });
          return;
        }
        if (win.minimized) return;
        const surface = windowElsRef.current
          .get(win.key)
          ?.querySelector<HTMLElement>(".clean-surface");
        const rect = surface?.getBoundingClientRect();
        let box: Rect;
        if (rect !== undefined && (rect.width > 0 || rect.height > 0)) {
          box = {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          };
        } else {
          const noTitlebar = win.kind === "popup";
          box = {
            x: Math.round(laidOut.x),
            y: Math.round(laidOut.y + (noTitlebar ? 0 : TITLEBAR_HEIGHT)),
            width: Math.round(laidOut.width),
            height: Math.round(
              Math.max(0, laidOut.height - (noTitlebar ? 0 : TITLEBAR_HEIGHT)),
            ),
          };
        }
        const key = `${box.x},${box.y},${box.width},${box.height}`;
        const entry = boundsRef.current.get(win.key) ?? {
          lastBounds: "",
          reportZero: false,
        };
        if (key === entry.lastBounds) return;
        entry.lastBounds = key;
        entry.reportZero = false;
        boundsRef.current.set(win.key, entry);
        domicile.windows.setBounds(appId, box);
      } catch {
        // The client may have closed between a change and this frame.
      }
    },
    [domicile],
  );

  // Report bounds after every window/layout commit, synchronously on commit.
  useLayoutEffect(() => {
    const laidOut = layoutWindows(windowState.windows, domicile);
    for (const item of laidOut) {
      reportBounds(item.win, item, item.zero || item.display === "none");
    }
  }, [windowState, displayVersion, domicile, reportBounds]);

  // Focus shell content once a newly focused/opened shell window is in the DOM.
  useLayoutEffect(() => {
    const key = pendingFocusRef.current;
    if (key === null) return;
    pendingFocusRef.current = null;
    focusShellContent(key);
  }, [windowState, focusShellContent]);

  const restoreFocus = useCallback(
    (state: WindowState): WindowState => {
      if (
        state.focusedKey !== undefined &&
        state.windows.some((win) => win.key === state.focusedKey)
      ) {
        return state;
      }
      const top = topVisibleWindow(state.windows);
      if (top !== undefined) {
        if (top.kind === "app" && top.appId !== undefined) {
          try {
            domicile.windows.focus(top.appId);
          } catch {
            // Ignore.
          }
        }
        return { ...state, focusedKey: top.key };
      }
      try {
        domicile.windows.focusShell();
      } catch {
        // No seat yet.
      }
      return state.focusedKey === undefined ? state : { ...state, focusedKey: undefined };
    },
    [domicile],
  );

  const focusWindow = useCallback(
    (key: string, notifyClient: boolean, focusContent: boolean): void => {
      const current = stateRef.current;
      const target = current.windows.find((win) => win.key === key);
      if (target === undefined) return;
      if (target.minimized) {
        const entry = boundsRef.current.get(key);
        if (entry !== undefined) entry.reportZero = false;
      }
      const updated: CleanWindow = {
        ...target,
        minimized: false,
        z: ++zCounterRef.current,
      };
      if (focusContent && updated.kind === "shell") {
        pendingFocusRef.current = key;
      }
      commit({
        windows: current.windows.map((win) => (win.key === key ? updated : win)),
        focusedKey: key,
      });
      if (notifyClient) {
        if (updated.kind === "app" || updated.kind === "popup") {
          if (updated.appId !== undefined) {
            try {
              domicile.windows.focus(updated.appId);
            } catch {
              // Client vanished.
            }
          }
        } else if (updated.kind === "shell" || updated.kind === "browser") {
          try {
            domicile.windows.focusShell();
          } catch {
            // No seat yet.
          }
        }
      }
    },
    [commit, domicile],
  );

  const removeWindow = useCallback(
    (key: string, restore = true): void => {
      const current = stateRef.current;
      if (!current.windows.some((win) => win.key === key)) return;
      boundsRef.current.delete(key);
      let next: WindowState = {
        windows: current.windows.filter((win) => win.key !== key),
        focusedKey: current.focusedKey === key ? undefined : current.focusedKey,
      };
      if (restore) next = restoreFocus(next);
      commit(next);
    },
    [commit, restoreFocus],
  );

  const openShellWindow = useCallback(
    (shellId: ShellWindowId): void => {
      const key = `shell:${shellId}`;
      const current = stateRef.current;
      const existing = current.windows.find((win) => win.key === key);
      if (existing !== undefined) {
        focusWindow(key, true, true);
        return;
      }
      const created = createShellWindow(
        shellId,
        domicile,
        cascadeRef,
        zCounterRef,
      );
      const focused: CleanWindow = { ...created, z: ++zCounterRef.current };
      pendingFocusRef.current = key;
      commit({ windows: [...current.windows, focused], focusedKey: key });
      try {
        domicile.windows.focusShell();
      } catch {
        // No seat yet.
      }
    },
    [commit, domicile, focusWindow],
  );

  const closeWindow = useCallback(
    (key: string): void => {
      const current = stateRef.current;
      const win = current.windows.find((item) => item.key === key);
      if (win === undefined || win.pendingClose) return;
      if (win.kind === "shell") {
        removeWindow(key, true);
        return;
      }
      commit({
        windows: current.windows.map((item) =>
          item.key === key ? { ...item, pendingClose: true } : item,
        ),
        focusedKey: current.focusedKey,
      });
      if (win.kind === "browser") {
        try {
          const browser = domicile.browser as unknown as {
            close?: (id: string) => void;
          };
          browser.close?.(win.browserId ?? "");
        } catch {
          // Browser closed already.
        }
        return;
      }
      if (win.appId !== undefined) {
        try {
          domicile.windows.close(win.appId);
        } catch {
          const latest = stateRef.current;
          commit({
            windows: latest.windows.map((item) =>
              item.key === key ? { ...item, pendingClose: false } : item,
            ),
            focusedKey: latest.focusedKey,
          });
        }
      }
    },
    [commit, domicile, removeWindow],
  );

  const minimizeWindow = useCallback(
    (key: string): void => {
      const current = stateRef.current;
      const win = current.windows.find((item) => item.key === key);
      if (win === undefined || win.kind === "popup") return;
      let next: WindowState = {
        windows: current.windows.map((item) =>
          item.key === key ? { ...item, minimized: true } : item,
        ),
        focusedKey: current.focusedKey,
      };
      if (current.focusedKey === key) {
        next = { ...next, focusedKey: undefined };
        next = restoreFocus(next);
      }
      commit(next);
    },
    [commit, restoreFocus],
  );

  const toggleMaximize = useCallback(
    (key: string): void => {
      const current = stateRef.current;
      const win = current.windows.find((item) => item.key === key);
      if (
        win === undefined ||
        win.kind === "popup" ||
        (win.kind === "shell" && win.shellId === "trash")
      ) {
        return;
      }
      let updated: CleanWindow;
      if (win.maximized) {
        updated = { ...win, maximized: false };
        if (win.restore !== undefined) {
          const r = fitBox(domicile, win.restore, win.minWidth, win.minHeight);
          updated = { ...updated, x: r.x, y: r.y, width: r.width, height: r.height };
        }
      } else {
        updated = {
          ...win,
          restore: { x: win.x, y: win.y, width: win.width, height: win.height },
          maximized: true,
        };
      }
      const focused: CleanWindow = { ...updated, z: ++zCounterRef.current };
      commit({
        windows: current.windows.map((item) => (item.key === key ? focused : item)),
        focusedKey: key,
      });
    },
    [commit, domicile],
  );

  const reconcile = useCallback((): void => {
    const current = stateRef.current;
    const next = reconcileState(
      current,
      domicile,
      cascadeRef,
      zCounterRef,
      boundsRef,
    );
    if (next !== current) commit(next);
  }, [commit, domicile]);

  const syncFocusFromCompositor = useCallback((): void => {
    const current = stateRef.current;
    let focused: string | undefined;
    try {
      focused = domicile.windows?.focused;
    } catch {
      focused = undefined;
    }
    let next = current;
    if (focused !== undefined) {
      const key = `app:${focused}`;
      const win = current.windows.find((item) => item.key === key);
      if (win !== undefined && !win.minimized) {
        const z = ++zCounterRef.current;
        next = {
          windows: current.windows.map((item) =>
            item.key === key ? { ...item, z } : item,
          ),
          focusedKey: key,
        };
      }
    } else {
      const active =
        current.focusedKey === undefined
          ? undefined
          : current.windows.find((item) => item.key === current.focusedKey);
      if (active !== undefined && active.kind !== "shell") {
        next = { ...current, focusedKey: undefined };
      }
    }
    if (next !== current) commit(next);
  }, [commit, domicile]);

  const focusAppWindow = useCallback(
    (appId: string): void => {
      const key = `app:${appId}`;
      if (stateRef.current.windows.some((win) => win.key === key)) {
        focusWindow(key, false, false);
      }
    },
    [focusWindow],
  );

  const launchCatalogApp = useCallback(
    (app: CatalogApp): void => {
      const running = findWindowForCatalog(stateRef.current.windows, app);
      if (running !== undefined) {
        focusWindow(running.key, true, false);
        return;
      }
      try {
        domicile.processes.launch([...app.command]);
      } catch (error) {
        showToast(
          `Could not launch ${app.name}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    },
    [domicile, focusWindow, showToast],
  );

  const clearShellFocus = useCallback((): void => {
    const current = stateRef.current;
    if (
      current.focusedKey !== undefined &&
      current.focusedKey.startsWith("shell:")
    ) {
      commit({ windows: current.windows, focusedKey: undefined });
    }
    try {
      domicile.windows.focusShell();
    } catch {
      // No seat yet.
    }
  }, [commit, domicile]);

  const reconcileDisplays = useCallback((): void => {
    const current = stateRef.current;
    const area = workArea(domicile);
    let changed = false;
    const windows = current.windows.map((win) => {
      if (win.kind === "popup" || win.maximized) return win;
      const fitted = fitBox(domicile, win, win.minWidth, win.minHeight);
      let x = fitted.x;
      let y = fitted.y;
      const width = fitted.width;
      const height = fitted.height;
      let restore = win.restore;
      if (restore !== undefined) {
        restore = fitBox(domicile, restore, win.minWidth, win.minHeight);
      }
      if (x + width > area.x + area.width) x = area.x + area.width - width;
      if (y + height > area.y + area.height) y = area.y + area.height - height;
      if (
        x !== win.x ||
        y !== win.y ||
        width !== win.width ||
        height !== win.height ||
        restore !== win.restore
      ) {
        changed = true;
        const nextWin: CleanWindow = { ...win, x, y, width, height };
        if (restore !== undefined) nextWin.restore = restore;
        return nextWin;
      }
      return win;
    });
    if (changed) commit({ windows, focusedKey: current.focusedKey });
    setDisplayVersion((value) => value + 1);
  }, [commit, domicile]);

  const onWindowPointerDownCapture = useCallback(
    (win: CleanWindow, event: ReactPointerEvent<HTMLDivElement>): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("[data-clean-resize]") !== null) return;
      if (target?.closest("button") !== null) return;
      if (stateRef.current.focusedKey === win.key) {
        if (win.kind === "app" || win.kind === "popup") {
          if (win.appId !== undefined) {
            try {
              domicile.windows.focus(win.appId);
            } catch {
              // The client may have closed.
            }
          }
        } else if (win.kind === "shell" || win.kind === "browser") {
          try {
            domicile.windows.focusShell();
          } catch {
            // No seat yet.
          }
        }
        return;
      }
      focusWindow(win.key, true, false);
    },
    [domicile, focusWindow],
  );

  const startDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, key: string): void => {
      if (event.button !== 0) return;
      event.preventDefault();
      focusWindow(key, false, false);
      const current = stateRef.current;
      let win = current.windows.find((item) => item.key === key);
      if (win === undefined) return;

      if (win.maximized) {
        const maximizedArea = workArea(domicile);
        const ratio =
          maximizedArea.width > 0
            ? clamp((event.clientX - maximizedArea.x) / maximizedArea.width, 0, 1)
            : 0.5;
        const restore = win.restore ?? centeredBox(domicile, 900, 580);
        const fitted = fitBox(domicile, restore, win.minWidth, win.minHeight);
        const x = Math.round(event.clientX - fitted.width * ratio);
        const y = Math.max(
          maximizedArea.y,
          Math.round(event.clientY - TITLEBAR_HEIGHT / 2),
        );
        const restored: CleanWindow = {
          ...win,
          maximized: false,
          restore: undefined,
          x,
          y,
          width: fitted.width,
          height: fitted.height,
        };
        const latest = stateRef.current;
        commit({
          windows: latest.windows.map((item) =>
            item.key === key ? restored : item,
          ),
          focusedKey: latest.focusedKey,
        });
        win = restored;
      }

      const startX = event.clientX;
      const startY = event.clientY;
      const originX = win.x;
      const originY = win.y;
      const width = win.width;
      const area = workArea(domicile);
      setDraggingKey(key);

      // Coalesce pointer moves to one layout/React commit per display frame.
      // Raw pointermove arrives at the mouse polling rate; committing on each
      // one turned a drag into hundreds of React renders and setBounds calls
      // per second and made windows trail the pointer.
      let frame: number | null = null;
      let pending: PointerEvent | null = null;
      const applyMove = (ev: PointerEvent): void => {
        const latest = stateRef.current;
        const target = latest.windows.find((item) => item.key === key);
        if (target === undefined) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const x = clamp(
          originX + dx,
          area.x - width + 96,
          area.x + area.width - 96,
        );
        const y = clamp(
          originY + dy,
          area.y,
          area.y + area.height - TITLEBAR_HEIGHT,
        );
        commit({
          windows: latest.windows.map((item) =>
            item.key === key ? { ...item, x, y } : item,
          ),
          focusedKey: latest.focusedKey,
        });
      };
      const move = (ev: PointerEvent): void => {
        pending = ev;
        if (frame !== null) return;
        frame = requestAnimationFrame(() => {
          frame = null;
          const latest = pending;
          pending = null;
          if (latest !== null) applyMove(latest);
        });
      };
      const flush = (): void => {
        if (frame !== null) {
          cancelAnimationFrame(frame);
          frame = null;
        }
        const latest = pending;
        pending = null;
        if (latest !== null) applyMove(latest);
      };
      const removeListeners = (): void => {
        document.removeEventListener("pointermove", move, true);
        document.removeEventListener("pointerup", finish, true);
        document.removeEventListener("pointercancel", finish, true);
      };
      const finish = (): void => {
        flush();
        removeListeners();
        activeCleanupRef.current = null;
        setDraggingKey(null);
      };
      activeCleanupRef.current = () => {
        if (frame !== null) {
          cancelAnimationFrame(frame);
          frame = null;
        }
        pending = null;
        removeListeners();
      };
      document.addEventListener("pointermove", move, true);
      document.addEventListener("pointerup", finish, true);
      document.addEventListener("pointercancel", finish, true);
    },
    [commit, domicile, focusWindow],
  );

  const onTitlebarPointerDown = useCallback(
    (win: CleanWindow, event: ReactPointerEvent<HTMLDivElement>): void => {
      if (
        event.target instanceof Element &&
        event.target.closest("button") !== null
      ) {
        return;
      }
      startDrag(event, win.key);
    },
    [startDrag],
  );

  const onTitlebarDoubleClick = useCallback(
    (win: CleanWindow): void => {
      toggleMaximize(win.key);
    },
    [toggleMaximize],
  );

  const onTitlebarContextMenu = useCallback(
    (win: CleanWindow): void => {
      focusWindow(win.key, false, false);
    },
    [focusWindow],
  );

  const startResize = useCallback(
    (
      event: ReactPointerEvent<HTMLDivElement>,
      key: string,
      side: string,
    ): void => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      focusWindow(key, false, false);
      const current = stateRef.current;
      const win = current.windows.find((item) => item.key === key);
      if (
        win === undefined ||
        win.maximized ||
        win.kind === "popup"
      ) {
        return;
      }
      const startX = event.clientX;
      const startY = event.clientY;
      const start = { x: win.x, y: win.y, width: win.width, height: win.height };
      const area = workArea(domicile);
      const hasN = side.includes("n");
      const hasS = side.includes("s");
      const hasE = side.includes("e");
      const hasW = side.includes("w");
      const minWidth = win.minWidth;
      const minHeight = win.minHeight;
      const maxWidth = win.maxWidth;
      const maxHeight = win.maxHeight;

      let frame: number | null = null;
      let pending: PointerEvent | null = null;
      const applyMove = (ev: PointerEvent): void => {
        const latest = stateRef.current;
        const target = latest.windows.find((item) => item.key === key);
        if (target === undefined) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        let left = start.x;
        let top = start.y;
        let right = start.x + start.width;
        let bottom = start.y + start.height;
        if (hasW) left = clamp(start.x + dx, area.x, right - minWidth);
        if (hasE) right = clamp(right + dx, left + minWidth, area.x + area.width);
        if (hasN) top = clamp(start.y + dy, area.y, bottom - minHeight);
        if (hasS) bottom = clamp(bottom + dy, top + minHeight, area.y + area.height);
        if (maxWidth !== undefined) right = Math.min(right, left + maxWidth);
        if (maxHeight !== undefined) bottom = Math.min(bottom, top + maxHeight);
        commit({
          windows: latest.windows.map((item) =>
            item.key === key
              ? {
                  ...item,
                  x: Math.round(left),
                  y: Math.round(top),
                  width: Math.round(right - left),
                  height: Math.round(bottom - top),
                }
              : item,
          ),
          focusedKey: latest.focusedKey,
        });
      };
      const move = (ev: PointerEvent): void => {
        pending = ev;
        if (frame !== null) return;
        frame = requestAnimationFrame(() => {
          frame = null;
          const latest = pending;
          pending = null;
          if (latest !== null) applyMove(latest);
        });
      };
      const flush = (): void => {
        if (frame !== null) {
          cancelAnimationFrame(frame);
          frame = null;
        }
        const latest = pending;
        pending = null;
        if (latest !== null) applyMove(latest);
      };
      const removeListeners = (): void => {
        document.removeEventListener("pointermove", move, true);
        document.removeEventListener("pointerup", finish, true);
        document.removeEventListener("pointercancel", finish, true);
      };
      const finish = (): void => {
        flush();
        removeListeners();
        activeCleanupRef.current = null;
      };
      activeCleanupRef.current = () => {
        if (frame !== null) {
          cancelAnimationFrame(frame);
          frame = null;
        }
        pending = null;
        removeListeners();
      };
      document.addEventListener("pointermove", move, true);
      document.addEventListener("pointerup", finish, true);
      document.addEventListener("pointercancel", finish, true);
    },
    [commit, domicile, focusWindow],
  );

  const onResizePointerDown = useCallback(
    (
      win: CleanWindow,
      side: string,
      event: ReactPointerEvent<HTMLDivElement>,
    ): void => {
      startResize(event, win.key, side);
    },
    [startResize],
  );

  // Tell the compositor the shell page owns the keyboard on startup, and drop
  // any in-flight drag listeners on unmount.
  useEffect(() => {
    if (stateRef.current.focusedKey?.startsWith("shell:")) {
      try {
        domicile.windows.focusShell();
      } catch {
        // No seat yet.
      }
    }
    return () => {
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
    };
  }, [domicile]);

  return {
    windowState,
    draggingKey,
    registerWindowElement,
    reconcile,
    syncFocusFromCompositor,
    focusAppWindow,
    focusWindow,
    openShellWindow,
    closeWindow,
    minimizeWindow,
    toggleMaximize,
    launchCatalogApp,
    clearShellFocus,
    reconcileDisplays,
    onWindowPointerDownCapture,
    onTitlebarPointerDown,
    onTitlebarDoubleClick,
    onTitlebarContextMenu,
    onResizePointerDown,
  };
};
