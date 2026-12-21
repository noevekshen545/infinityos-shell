import type { Domicile } from "@domicile-desktop/sdk/shell";
import type {
  BrowserWindow,
  CleanWindow,
  ClientWindow,
  Display,
  LaidOutWindow,
  Rect,
  ThemeName,
} from "./types";

export const TITLEBAR_HEIGHT = 42;
export const MENU_HEIGHT = 30;
export const DOCK_CLEARANCE = 96;
export const MIN_WIDTH = 320;
export const MIN_HEIGHT = 220;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Unwrap a `Result`-shaped value without depending on its concrete class. */
export const resultOr = <T>(result: unknown, fallback: T): T => {
  try {
    if (isRecord(result)) {
      const unwrapOr = result.unwrapOr;
      if (typeof unwrapOr === "function") {
        const value = (unwrapOr as (fallback: T) => T).call(result, fallback);
        return value ?? fallback;
      }
      const isOk = result.isOk;
      const unwrap = result.unwrap;
      if (
        typeof isOk === "function" &&
        (isOk as () => boolean).call(result) === true &&
        typeof unwrap === "function"
      ) {
        return ((unwrap as () => T).call(result) ?? fallback) as T;
      }
    }
  } catch {
    return fallback;
  }
  return fallback;
};

/** Unwrap an `Option`-shaped value without depending on its concrete class. */
export const optionOr = <T>(option: unknown, fallback: T): T => {
  try {
    if (isRecord(option)) {
      const unwrapOr = option.unwrapOr;
      if (typeof unwrapOr === "function") {
        const value = (unwrapOr as (fallback: T) => T).call(option, fallback);
        return value ?? fallback;
      }
      const isSome = option.isSome;
      const unwrap = option.unwrap;
      if (
        typeof isSome === "function" &&
        (isSome as () => boolean).call(option) === true &&
        typeof unwrap === "function"
      ) {
        return ((unwrap as () => T).call(option) ?? fallback) as T;
      }
    }
  } catch {
    return fallback;
  }
  return fallback;
};

export const readTheme = (domicile: Domicile): ThemeName => {
  try {
    return domicile.theme?.current === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
};

export const primaryDisplay = (domicile: Domicile): Display | undefined => {
  try {
    const list = domicile.displays?.list;
    if (list === undefined || list.length === 0) return undefined;
    return list.find((display) => display.x === 0 && display.y === 0) ?? list[0];
  } catch {
    return undefined;
  }
};

export const screenArea = (domicile: Domicile): Rect => {
  const display = primaryDisplay(domicile);
  if (display !== undefined) {
    return {
      x: display.x,
      y: display.y,
      width: Math.max(320, display.width),
      height: Math.max(240, display.height),
    };
  }
  return {
    x: 0,
    y: 0,
    width: Math.max(320, globalThis.innerWidth || 1280),
    height: Math.max(240, globalThis.innerHeight || 800),
  };
};

export const workArea = (domicile: Domicile): Rect => {
  const area = screenArea(domicile);
  const top = area.y + MENU_HEIGHT + 8;
  const bottom = area.y + area.height - DOCK_CLEARANCE;
  return {
    x: area.x + 10,
    y: top,
    width: Math.max(300, area.width - 20),
    height: Math.max(200, bottom - top),
  };
};

export const fitBox = (
  domicile: Domicile,
  box: Rect,
  minWidth = MIN_WIDTH,
  minHeight = MIN_HEIGHT,
): Rect => {
  const area = workArea(domicile);
  const width = clamp(
    Math.round(box.width),
    Math.min(minWidth, area.width),
    area.width,
  );
  const height = clamp(
    Math.round(box.height),
    Math.min(minHeight, area.height),
    area.height,
  );
  const x = clamp(Math.round(box.x), area.x, area.x + area.width - width);
  const y = clamp(Math.round(box.y), area.y, area.y + area.height - height);
  return { x, y, width, height };
};

export const centeredBox = (
  domicile: Domicile,
  width: number,
  height: number,
  offset = 0,
): Rect => {
  const area = workArea(domicile);
  return fitBox(
    domicile,
    {
      x: area.x + (area.width - width) / 2 + offset,
      y: area.y + (area.height - height) / 2 + offset,
      width,
      height,
    },
    Math.min(width, MIN_WIDTH),
    Math.min(height, MIN_HEIGHT),
  );
};

export const readClientWindows = (domicile: Domicile): ClientWindow[] => {
  try {
    return [...(domicile.windows?.list ?? [])];
  } catch {
    return [];
  }
};

export const readBrowserWindows = (domicile: Domicile): BrowserWindow[] => {
  try {
    return [...(domicile.browser?.windows ?? [])];
  } catch {
    return [];
  }
};

/**
 * Compute effective geometry for every window, mirroring the old imperative
 * applyLayout/layoutPopup pass. Pure: no DOM or Domicile calls.
 */
export const layoutWindows = (
  windows: readonly CleanWindow[],
  domicile: Domicile,
): LaidOutWindow[] => {
  const area = workArea(domicile);
  const topZ = windows.reduce((max, win) => Math.max(max, win.z), 0);
  const byKey = new Map(windows.map((win) => [win.key, win] as const));
  const effective = new Map<
    string,
    { x: number; y: number; width: number; height: number; hidden: boolean }
  >();
  const laidOut: LaidOutWindow[] = [];

  // Non-popups first so popups can position against their parent's effective box.
  for (const win of windows) {
    if (win.kind === "popup") continue;
    if (win.minimized) {
      effective.set(win.key, {
        x: win.x,
        y: win.y,
        width: win.width,
        height: win.height,
        hidden: true,
      });
      laidOut.push({
        win,
        x: win.x,
        y: win.y,
        width: win.width,
        height: win.height,
        z: win.z,
        display: "none",
        zero: true,
      });
      continue;
    }
    const box = win.maximized
      ? { x: area.x, y: area.y, width: area.width, height: area.height }
      : { x: win.x, y: win.y, width: win.width, height: win.height };
    effective.set(win.key, { ...box, hidden: false });
    laidOut.push({
      win,
      ...box,
      z: win.z,
      display: "flex",
      zero: false,
    });
  }

  for (const win of windows) {
    if (win.kind !== "popup") continue;
    const source = readClientWindows(domicile).find(
      (item) => item.appId === win.appId,
    );
    const parentKey =
      source?.parent === undefined ? undefined : `app:${source.parent}`;
    const parent = parentKey === undefined ? undefined : byKey.get(parentKey);
    const parentBox = parentKey === undefined ? undefined : effective.get(parentKey);
    if (parent !== undefined && parentBox !== undefined && parentBox.hidden) {
      laidOut.push({
        win,
        x: win.x,
        y: win.y,
        width: win.width,
        height: win.height,
        z: topZ + 1,
        display: "none",
        zero: true,
      });
      continue;
    }
    const parentContentTop =
      parentBox === undefined ? area.y : parentBox.y + TITLEBAR_HEIGHT;
    const parentX = parentBox === undefined ? area.x : parentBox.x;
    const parentWidth = parentBox === undefined ? area.width : parentBox.width;
    const width = Math.max(1, win.width);
    const height = Math.max(1, win.height);
    const x = clamp(parentX + win.popupX, area.x, parentX + parentWidth - width);
    const y = clamp(
      parentContentTop + win.popupY,
      area.y,
      area.y + area.height - height,
    );
    laidOut.push({
      win,
      x,
      y,
      width,
      height,
      z: topZ + 1,
      display: "block",
      zero: false,
    });
  }

  return laidOut;
};
