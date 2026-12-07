/** Geometry shared by the window manager and the shell chrome. */

export type DisplayBox = {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export const displayAt = (
  displays: readonly DisplayBox[],
  x: number,
  y: number,
): DisplayBox | undefined =>
  displays.find(
    (display) =>
      x >= display.x &&
      x < display.x + display.width &&
      y >= display.y &&
      y < display.y + display.height,
  );

const distanceTo = (display: DisplayBox, x: number, y: number): number => {
  const dx = Math.max(display.x - x, 0, x - (display.x + display.width));
  const dy = Math.max(display.y - y, 0, y - (display.y + display.height));
  return dx * dx + dy * dy;
};

/** The containing display, else the closest one, else none. */
export const nearestDisplay = (
  displays: readonly DisplayBox[],
  x: number,
  y: number,
): DisplayBox | undefined => {
  let best: DisplayBox | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const display of displays) {
    const distance = distanceTo(display, x, y);
    if (distance < bestDistance) {
      best = display;
      bestDistance = distance;
    }
  }
  return best;
};

/** The display with the largest overlap with a window, else the closest. */
export const displayForBox = (
  displays: readonly DisplayBox[],
  box: Box,
): DisplayBox | undefined => {
  const center = {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  };
  const containing = displayAt(displays, center.x, center.y);
  if (containing !== undefined) return containing;
  let best: DisplayBox | undefined;
  let bestArea = 0;
  for (const display of displays) {
    const left = Math.max(display.x, box.x);
    const right = Math.min(display.x + display.width, box.x + box.width);
    const top = Math.max(display.y, box.y);
    const bottom = Math.min(display.y + display.height, box.y + box.height);
    const area = Math.max(0, right - left) * Math.max(0, bottom - top);
    if (area > bestArea) {
      best = display;
      bestArea = area;
    }
  }
  return best ?? nearestDisplay(displays, center.x, center.y);
};

/** The bounding box of every display, or the supplied fallback when empty. */
export const virtualBounds = (
  displays: readonly DisplayBox[],
  fallback: Box,
): Box => {
  if (displays.length === 0) return fallback;
  const left = Math.min(...displays.map((display) => display.x));
  const top = Math.min(...displays.map((display) => display.y));
  const right = Math.max(...displays.map((display) => display.x + display.width));
  const bottom = Math.max(...displays.map((display) => display.y + display.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
};
