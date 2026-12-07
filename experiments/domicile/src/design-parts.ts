/**
 * Named component styles captured from the inspector.
 *
 * The inspector already persists selectors and declarations. This small store
 * groups those selectors by component so a dock, panel, window or launcher can
 * be moved between designs (including the blank design) without copying a
 * whole theme.
 */

import type { InspectorRule, InspectorState } from "./inspector";

export const DESIGN_PARTS_KEY = "infinityos.domicile.design-parts.v1";

export type DesignPartKind = "panel" | "dock" | "window" | "launcher" | "desktop" | "element";

export type DesignPart = {
  id: string;
  name: string;
  kind: DesignPartKind;
  createdAt: number;
  rules: Record<string, InspectorRule>;
};

const validKind = (value: unknown): value is DesignPartKind =>
  value === "panel" ||
  value === "dock" ||
  value === "window" ||
  value === "launcher" ||
  value === "desktop" ||
  value === "element";

export const readDesignParts = (): DesignPart[] => {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(DESIGN_PARTS_KEY);
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const result: DesignPart[] = [];
    for (const item of parsed) {
      if (item === null || typeof item !== "object") continue;
      const value = item as Record<string, unknown>;
      if (
        typeof value.id !== "string" ||
        typeof value.name !== "string" ||
        !validKind(value.kind) ||
        value.rules === null ||
        typeof value.rules !== "object"
      ) {
        continue;
      }
      result.push({
        id: value.id.slice(0, 80),
        name: value.name.slice(0, 80),
        kind: value.kind,
        createdAt: typeof value.createdAt === "number" ? value.createdAt : Date.now(),
        rules: value.rules as Record<string, InspectorRule>,
      });
      if (result.length >= 40) break;
    }
    return result;
  } catch {
    return [];
  }
};

const writeDesignParts = (parts: readonly DesignPart[]): boolean => {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(DESIGN_PARTS_KEY, JSON.stringify(parts.slice(0, 40)));
    return true;
  } catch {
    return false;
  }
};

export const saveDesignPart = (
  name: string,
  kind: DesignPartKind,
  rules: Record<string, InspectorRule>,
): DesignPart | undefined => {
  const parts = readDesignParts();
  if (Object.keys(rules).length === 0) return undefined;
  const part: DesignPart = {
    id: `part-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim().slice(0, 80) || "Saved part",
    kind,
    createdAt: Date.now(),
    rules: JSON.parse(JSON.stringify(rules)) as Record<string, InspectorRule>,
  };
  if (!writeDesignParts([part, ...parts])) return undefined;
  return part;
};

export const deleteDesignPart = (id: string): void => {
  writeDesignParts(readDesignParts().filter((part) => part.id !== id));
};

/** Remove the exact selectors contributed by a saved component. */
export const removeDesignPartRules = (
  part: DesignPart,
  state: InspectorState,
): InspectorState => {
  for (const selector of Object.keys(part.rules)) delete state.rules[selector];
  return state;
};

/**
 * Collect the current inspector rules that belong to the component containing
 * `element`. `closestSelector` is the component root (`.dock`, `.panel`, ...).
 */
export const collectPartRules = (
  element: Element,
  rootSelector: string,
  state: InspectorState,
): { kind: DesignPartKind; root: HTMLElement | null; rules: Record<string, InspectorRule> } => {
  const root = element.closest<HTMLElement>(rootSelector);
  if (root === null) return { kind: "element", root: null, rules: {} };
  const kind: DesignPartKind =
    rootSelector === ".dock"
      ? "dock"
      : rootSelector === ".panel"
        ? "panel"
        : rootSelector === ".window"
          ? "window"
          : rootSelector === ".launcher-window"
            ? "launcher"
            : rootSelector === ".desktop"
              ? "desktop"
              : "element";
  const rules: Record<string, InspectorRule> = {};
  for (const [selector, rule] of Object.entries(state.rules)) {
    let matches: Element | null = null;
    try {
      matches = document.querySelector(selector);
    } catch {
      continue;
    }
    if (matches === null) continue;
    if (matches === root || root.contains(matches)) {
      rules[selector] = rule;
    }
  }
  return { kind, root, rules };
};
