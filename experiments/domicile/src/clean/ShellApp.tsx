import type { Domicile } from "@domicile-desktop/sdk/shell";
import { useCallback, useEffect, useRef, useState } from "react";
import { AboutWindow } from "./AboutWindow";
import { findCatalogForWindow, loadCatalog } from "./catalog";
import { BUILTIN_APPS, SHORTCUT } from "./content";
import { CursorLab } from "./CursorLab";
import { DesktopIcons } from "./DesktopIcons";
import { useDomicileEvent } from "./domicile-react";
import { Dock } from "./Dock";
import { layoutWindows, readTheme } from "./geometry";
import { Launcher } from "./Launcher";
import { MenuBar } from "./MenuBar";
import { NotesWindow } from "./NotesWindow";
import { Toasts } from "./Toasts";
import { TrashWindow } from "./TrashWindow";
import type {
  BuiltinId,
  CatalogApp,
  CleanWindow,
  MenuDef,
  MenuEntry,
  ShellApp as ShellAppItem,
  ThemeName,
  ToastItem,
} from "./types";
import { useWindowManager } from "./useWindowManager";
import { WindowLayer } from "./WindowLayer";

const shellWindowName = (win: CleanWindow): string => {
  switch (win.shellId) {
    case "cursor-lab":
      return "Cursor Lab";
    case "notes":
      return "Notes";
    case "about":
      return "About This InfinityOS";
    case "trash":
      return "Trash";
    default:
      return win.title;
  }
};

const formatClock = (now: Date): string => {
  const date = now.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const time = now.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${date}  ${time}`;
};

const defaultPerformanceMode = (): boolean => {
  try {
    return globalThis.localStorage?.getItem("infinityos.performanceMode") !== "off";
  } catch {
    return true;
  }
};

export const CleanShellApp = ({ domicile }: { domicile: Domicile }) => {
  const [performanceMode] = useState(defaultPerformanceMode);
  const [theme, setTheme] = useState<ThemeName>(() => readTheme(domicile));
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const activeMenuRef = useRef(activeMenu);
  activeMenuRef.current = activeMenu;

  const [launcherOpen, setLauncherOpen] = useState(false);
  const launcherOpenRef = useRef(launcherOpen);
  launcherOpenRef.current = launcherOpen;
  const [launcherMounted, setLauncherMounted] = useState(false);
  const [launcherQuery, setLauncherQuery] = useState("");
  const [launcherSelection, setLauncherSelection] = useState(0);

  const [selectedDesktopIcon, setSelectedDesktopIcon] = useState<string | null>(
    null,
  );
  const [catalog, setCatalog] = useState<CatalogApp[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef<Set<ReturnType<typeof globalThis.setTimeout>>>(
    new Set(),
  );
  const [now, setNow] = useState(() => new Date());

  const showToast = useCallback((text: string): void => {
    const id = ++toastIdRef.current;
    setToasts((current) => [...current, { id, text }]);
    const timer = globalThis.setTimeout(() => {
      toastTimersRef.current.delete(timer);
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 2600);
    toastTimersRef.current.add(timer);
  }, []);

  const reportError = useCallback(
    (error: unknown): void => {
      showToast(error instanceof Error ? error.message : String(error));
    },
    [showToast],
  );

  const manager = useWindowManager(domicile, showToast);
  const {
    windowState,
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
  } = manager;

  // Domicile subscriptions, guarded for older hosts without a namespace.
  useDomicileEvent(domicile.windows, "change", () => reconcile());
  useDomicileEvent(domicile.windows, "focuschange", () =>
    syncFocusFromCompositor(),
  );
  useDomicileEvent(domicile.windows, "focusrequest", (arg?: unknown) => {
    if (typeof arg === "string") focusAppWindow(arg);
  });
  useDomicileEvent(domicile.browser, "change", () => reconcile());
  useDomicileEvent(domicile.displays, "change", () => reconcileDisplays());
  useDomicileEvent(domicile.theme, "change", () => {
    setTheme(readTheme(domicile));
  });

  // Installed applications + icons (new Domicile API, legacy fallback).
  useEffect(() => {
    let cancelled = false;
    void loadCatalog(
      domicile,
      (next) => {
        if (!cancelled) setCatalog(next);
      },
      () => cancelled,
    );
    return () => {
      cancelled = true;
    };
  }, [domicile]);

  // Clock.  The menubar shows only HH:MM, so wake at the next minute
  // boundary instead of re-rendering the React tree every second.
  useEffect(() => {
    let timer: ReturnType<typeof globalThis.setTimeout>;
    const schedule = (): void => {
      const delay = 60_000 - (Date.now() % 60_000) + 40;
      timer = globalThis.setTimeout(() => {
        setNow(new Date());
        schedule();
      }, delay);
    };
    schedule();
    return () => globalThis.clearTimeout(timer);
  }, []);

  // Toast timers.
  useEffect(
    () => () => {
      for (const timer of toastTimersRef.current) globalThis.clearTimeout(timer);
      toastTimersRef.current.clear();
    },
    [],
  );

  // Window resize refits windows to the new work area.
  useEffect(() => {
    const onResize = (): void => reconcileDisplays();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [reconcileDisplays]);

  const openCursorLab = useCallback(
    () => openShellWindow("cursor-lab"),
    [openShellWindow],
  );
  const openNotes = useCallback(() => openShellWindow("notes"), [openShellWindow]);
  const openAbout = useCallback(() => openShellWindow("about"), [openShellWindow]);
  const openTrash = useCallback(() => openShellWindow("trash"), [openShellWindow]);

  const openLauncher = useCallback((): void => {
    setActiveMenu(null);
    setLauncherMounted(true);
    setLauncherOpen(true);
    setLauncherQuery("");
    setLauncherSelection(0);
  }, []);

  const closeLauncher = useCallback((): void => {
    if (!launcherOpenRef.current) return;
    setLauncherOpen(false);
    try {
      domicile.windows.focusShell();
    } catch {
      // Ignore.
    }
  }, [domicile]);

  const toggleLauncher = useCallback((): void => {
    if (launcherOpenRef.current) closeLauncher();
    else openLauncher();
  }, [closeLauncher, openLauncher]);

  const openBuiltin = useCallback(
    (id: BuiltinId): void => {
      switch (id) {
        case "cursor":
          openCursorLab();
          break;
        case "notes":
          openNotes();
          break;
        case "launcher":
          toggleLauncher();
          break;
        case "trash":
          openTrash();
          break;
      }
    },
    [openCursorLab, openNotes, openTrash, toggleLauncher],
  );

  const launchLauncherItem = useCallback(
    (app: ShellAppItem): void => {
      closeLauncher();
      if (app.kind === "builtin") openBuiltin(app.id);
      else launchCatalogApp(app);
    },
    [closeLauncher, launchCatalogApp, openBuiltin],
  );

  const handleQueryChange = useCallback((value: string): void => {
    setLauncherQuery(value);
    setLauncherSelection(0);
  }, []);

  const handleSelectionChange = useCallback((index: number): void => {
    setLauncherSelection(index);
  }, []);

  const toggleTheme = useCallback((): void => {
    const next: ThemeName = themeRef.current === "light" ? "dark" : "light";
    setTheme(next);
    try {
      domicile.theme?.set(next);
    } catch {
      // Local theme switching still works.
    }
  }, [domicile]);

  const exec = useCallback((command: string): void => {
    try {
      if (typeof document.execCommand === "function") document.execCommand(command);
    } catch {
      // Not every engine implements legacy edit commands.
    }
  }, []);

  const activeWindow =
    windowState.focusedKey === undefined
      ? undefined
      : windowState.windows.find(
          (win) => win.key === windowState.focusedKey && !win.minimized,
        );
  const activeWindowRef = useRef<CleanWindow | undefined>(activeWindow);
  activeWindowRef.current = activeWindow;

  const activeAppName =
    activeWindow === undefined
      ? "Finder"
      : activeWindow.kind === "shell"
        ? shellWindowName(activeWindow)
        : (findCatalogForWindow(catalog, activeWindow)?.name ??
          (activeWindow.title !== "" ? activeWindow.title : "Application"));

  const closeActiveWindow = useCallback((): void => {
    const win = activeWindowRef.current;
    if (win !== undefined) closeWindow(win.key);
  }, [closeWindow]);

  const minimizeActiveWindow = useCallback((): void => {
    const win = activeWindowRef.current;
    if (win !== undefined) minimizeWindow(win.key);
  }, [minimizeWindow]);

  const zoomActiveWindow = useCallback((): void => {
    const win = activeWindowRef.current;
    if (win !== undefined) toggleMaximize(win.key);
  }, [toggleMaximize]);

  const handleMenuToggle = useCallback((id: string | null): void => {
    setActiveMenu(id);
  }, []);

  const handleDesktopSelect = useCallback((id: string): void => {
    setSelectedDesktopIcon(id);
  }, []);

  const renderShellContent = useCallback(
    (shellId: string | undefined) => {
      switch (shellId) {
        case "cursor-lab":
          return <CursorLab />;
        case "notes":
          return <NotesWindow />;
        case "about":
          return <AboutWindow onOpenCursorLab={openCursorLab} />;
        case "trash":
          return <TrashWindow />;
        default:
          return null;
      }
    },
    [openCursorLab],
  );

  // Global pointer, focus and keyboard handling.
  useEffect(() => {
    const lastPointerTargetRef: { current: Element | undefined } = {
      current: undefined,
    };
    const onPointerMoveCapture = (event: Event): void => {
      lastPointerTargetRef.current =
        event.target instanceof Element ? event.target : undefined;
    };
    const onPointerDown = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : null;
      lastPointerTargetRef.current = target ?? undefined;
      if (
        activeMenuRef.current !== null &&
        target?.closest(".clean-menu-anchor") === null
      ) {
        setActiveMenu(null);
      }
      if (
        launcherOpenRef.current &&
        target !== null &&
        target.closest(".clean-launcher, .clean-status-action") === null
      ) {
        closeLauncher();
      }
      if (target !== null && target.closest(".clean-window") === null) {
        if (target.closest(".clean-dock, .clean-panel, .clean-launcher") === null) {
          clearShellFocus();
        }
      }
    };
    const onFocusRelease = (event: Event): void => {
      const detail = (event as CustomEvent<{ appId?: string }>).detail;
      const target = lastPointerTargetRef.current;
      if (detail?.appId === undefined || !(target instanceof Element)) return;
      const owner = target.closest<HTMLElement>(".clean-window[data-app-id]");
      if (owner?.dataset.appId !== detail.appId) return;
      if (target.closest("app[app-id], webview") === null) event.preventDefault();
    };
    const onFocusRequest = (event: Event): void => {
      const detail = (event as CustomEvent<{ appId?: string }>).detail;
      if (detail?.appId !== undefined) focusAppWindow(detail.appId);
    };
    const onKeyDown = (event: Event): void => {
      const keyEvent = event as KeyboardEvent;
      const mod = keyEvent.metaKey || keyEvent.ctrlKey;
      if (keyEvent.key === "Escape") {
        if (launcherOpenRef.current) {
          keyEvent.preventDefault();
          closeLauncher();
          return;
        }
        if (activeMenuRef.current !== null) {
          keyEvent.preventDefault();
          setActiveMenu(null);
          return;
        }
      }
      if (mod && (keyEvent.code === "Space" || keyEvent.key === " ")) {
        keyEvent.preventDefault();
        toggleLauncher();
        return;
      }
      if (!mod || keyEvent.altKey) return;
      const key = keyEvent.key.toLowerCase();
      if (key === "w") {
        if (activeWindowRef.current !== undefined) {
          keyEvent.preventDefault();
          closeActiveWindow();
        }
      } else if (key === "m") {
        if (activeWindowRef.current !== undefined) {
          keyEvent.preventDefault();
          minimizeActiveWindow();
        }
      } else if (key === "n") {
        keyEvent.preventDefault();
        openNotes();
      } else if (key === "," && keyEvent.metaKey) {
        keyEvent.preventDefault();
        openAbout();
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointermove", onPointerMoveCapture, true);
    document.addEventListener("domicile-focus-release-requested", onFocusRelease);
    document.addEventListener("domicile-focus-requested", onFocusRequest);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointermove", onPointerMoveCapture, true);
      document.removeEventListener(
        "domicile-focus-release-requested",
        onFocusRelease,
      );
      document.removeEventListener("domicile-focus-requested", onFocusRequest);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [
    clearShellFocus,
    closeActiveWindow,
    closeLauncher,
    focusAppWindow,
    minimizeActiveWindow,
    openAbout,
    openNotes,
    toggleLauncher,
  ]);

  const themeMenuLabel =
    theme === "light" ? "Use Dark Appearance" : "Use Light Appearance";

  const windowMenuEntries: MenuEntry[] = [];
  const windowList = [...windowState.windows]
    .filter((win) => win.kind !== "popup")
    .sort((a, b) => b.z - a.z);
  if (windowList.length === 0) {
    windowMenuEntries.push({ label: "No Open Windows", disabled: true });
  } else {
    for (const win of windowList) {
      windowMenuEntries.push({
        label: `${win.key === windowState.focusedKey ? "✓ " : ""}${win.title || "Window"}`,
        action: () => focusWindow(win.key, true, win.kind === "shell"),
      });
    }
  }
  windowMenuEntries.push(
    { separator: true },
    {
      label: "Minimize",
      disabled: activeWindow === undefined,
      action: minimizeActiveWindow,
    },
    {
      label: "Zoom",
      disabled: activeWindow === undefined,
      action: zoomActiveWindow,
    },
    {
      label: "Close",
      shortcut: `${SHORTCUT}W`,
      disabled: activeWindow === undefined,
      action: closeActiveWindow,
    },
  );

  const menuDefs: MenuDef[] = [
    {
      id: "logo",
      label: "InfinityOS",
      logo: true,
      items: [
        { label: "About This InfinityOS", action: openAbout },
        { separator: true },
        { label: "Cursor Lab", action: openCursorLab },
        { label: "Notes", action: openNotes },
        { separator: true },
        {
          label: "Close Window",
          shortcut: `${SHORTCUT}W`,
          disabled: activeWindow === undefined,
          action: closeActiveWindow,
        },
        {
          label: "Minimize",
          shortcut: `${SHORTCUT}M`,
          disabled: activeWindow === undefined,
          action: minimizeActiveWindow,
        },
        {
          label: "Zoom",
          disabled: activeWindow === undefined,
          action: zoomActiveWindow,
        },
        { separator: true },
        { label: themeMenuLabel, action: toggleTheme },
      ],
    },
    {
      id: "app",
      label: activeAppName,
      items: [
        { label: `About ${activeAppName}`, action: openAbout },
        { separator: true },
        {
          label: "Close Window",
          shortcut: `${SHORTCUT}W`,
          disabled: activeWindow === undefined,
          action: closeActiveWindow,
        },
        {
          label: "Minimize",
          shortcut: `${SHORTCUT}M`,
          disabled: activeWindow === undefined,
          action: minimizeActiveWindow,
        },
      ],
    },
    {
      id: "file",
      label: "File",
      items: [
        {
          label: "New Notes Window",
          shortcut: `${SHORTCUT}N`,
          action: openNotes,
        },
        { label: "New Cursor Lab Window", action: openCursorLab },
        { separator: true },
        {
          label: "Close Window",
          shortcut: `${SHORTCUT}W`,
          disabled: activeWindow === undefined,
          action: closeActiveWindow,
        },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { label: "Undo", shortcut: `${SHORTCUT}Z`, action: () => exec("undo") },
        { label: "Redo", shortcut: `${SHORTCUT}⇧Z`, action: () => exec("redo") },
        { separator: true },
        { label: "Cut", shortcut: `${SHORTCUT}X`, action: () => exec("cut") },
        { label: "Copy", shortcut: `${SHORTCUT}C`, action: () => exec("copy") },
        { label: "Paste", shortcut: `${SHORTCUT}V`, action: () => exec("paste") },
        {
          label: "Select All",
          shortcut: `${SHORTCUT}A`,
          action: () => exec("selectAll"),
        },
      ],
    },
    {
      id: "view",
      label: "View",
      items: [
        {
          label: "Open Launcher",
          shortcut: `${SHORTCUT}Space`,
          action: openLauncher,
        },
        { label: themeMenuLabel, action: toggleTheme },
        { separator: true },
        { label: "Open Cursor Lab", action: openCursorLab },
        { label: "Open Notes", action: openNotes },
      ],
    },
    {
      id: "window",
      label: "Window",
      items: windowMenuEntries,
    },
    {
      id: "help",
      label: "Help",
      items: [
        { label: "Cursor Lab", action: openCursorLab },
        { label: "About This InfinityOS", action: openAbout },
      ],
    },
  ];

  const launcherApps: ShellAppItem[] = [
    ...BUILTIN_APPS.filter(
      (app) => app.id !== "trash" && app.id !== "launcher",
    ),
    ...catalog,
  ];
  const needle = launcherQuery.trim().toLowerCase();
  const filteredLauncherApps =
    needle === ""
      ? launcherApps
      : launcherApps.filter((app) => {
          const haystack =
            app.kind === "builtin"
              ? `${app.name} ${app.comment} ${app.keywords}`
              : `${app.name} ${app.comment} ${app.keywords} ${app.id}`;
          return haystack.toLowerCase().includes(needle);
        });
  const effectiveSelection = Math.min(
    launcherSelection,
    Math.max(0, filteredLauncherApps.length - 1),
  );

  const laidOut = layoutWindows(windowState.windows, domicile);
  const clockText = formatClock(now);

  return (
    <div
      className={`clean-desktop${performanceMode ? " performance-mode" : ""}`}
      data-clean-shell="v2"
      data-shell-design="macos"
      data-theme={theme}
    >
      <div className="clean-wallpaper" aria-hidden="true" />
      <div className="clean-wallpaper-grain" aria-hidden="true" />
      <DesktopIcons
        selected={selectedDesktopIcon}
        onSelect={handleDesktopSelect}
        onOpenAbout={openAbout}
        onOpenCursorLab={openCursorLab}
        onOpenNotes={openNotes}
      />
      <WindowLayer
        windowState={windowState}
        laidOut={laidOut}
        manager={manager}
        renderShellContent={renderShellContent}
      />
      <MenuBar
        menus={menuDefs}
        activeMenu={activeMenu}
        onMenuToggle={handleMenuToggle}
        onToggleTheme={toggleTheme}
        onToggleLauncher={toggleLauncher}
        onMenuError={reportError}
        clockText={clockText}
      />
      <Dock
        windowState={windowState}
        catalog={catalog}
        launcherOpen={launcherOpen}
        onOpenCursorLab={openCursorLab}
        onOpenNotes={openNotes}
        onOpenTrash={openTrash}
        onToggleLauncher={toggleLauncher}
        onLaunchCatalogApp={launchCatalogApp}
        onError={reportError}
      />
      <div className="clean-overlay-root">
        {launcherMounted ? (
          <Launcher
            open={launcherOpen}
            query={launcherQuery}
            items={filteredLauncherApps}
            selection={effectiveSelection}
            onQueryChange={handleQueryChange}
            onSelectionChange={handleSelectionChange}
            onLaunch={launchLauncherItem}
            onClose={closeLauncher}
          />
        ) : null}
      </div>
      <Toasts toasts={toasts} />
    </div>
  );
};
