/**
 * Shared types for the InfinityOS Clean Shell v2.
 *
 * Cursor policy: nothing in this shell assigns a root cursor, hides the native
 * cursor, or uses custom cursor images. Interactive surfaces only use ordinary
 * CSS cursor keywords so Domicile can drive the native XCursor theme; native
 * client cursors are forwarded only when they are named CSS keywords.
 */

import type { Domicile } from "@domicile-desktop/sdk/shell";

export type ClientWindow = NonNullable<Domicile["windows"]["list"]>[number];
export type BrowserWindow = NonNullable<Domicile["browser"]["windows"]>[number];
export type Display = NonNullable<Domicile["displays"]["list"]>[number];
export type ThemeName = "light" | "dark";

export type Rect = { x: number; y: number; width: number; height: number };

export type WinKind = "app" | "popup" | "browser" | "shell";

export type BuiltinIcon =
  | "cursor"
  | "notes"
  | "trash"
  | "launcher"
  | "disk"
  | "about"
  | "app";

export type BuiltinId = "cursor" | "notes" | "trash" | "launcher";

export type BuiltinApp = {
  kind: "builtin";
  id: BuiltinId;
  name: string;
  comment: string;
  icon: BuiltinIcon;
  keywords: string;
};

export type CatalogApp = {
  kind: "catalog";
  id: string;
  key: string;
  name: string;
  comment: string;
  keywords: string;
  command: readonly string[];
  icon: string | undefined;
  iconUrl?: string;
  windowClass?: string;
};

export type ShellApp = BuiltinApp | CatalogApp;

export type CleanWindow = {
  key: string;
  kind: WinKind;
  appId?: string;
  browserId?: string;
  shellId?: string;
  title: string;
  desktopId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  restore?: Rect;
  popupX: number;
  popupY: number;
  minWidth: number;
  minHeight: number;
  maxWidth?: number;
  maxHeight?: number;
  minimized: boolean;
  maximized: boolean;
  dialog: boolean;
  urgent: boolean;
  /** Native client cursor keyword; never an image/URL in the clean shell. */
  cursor?: string;
  resizable: boolean;
  z: number;
  pendingClose: boolean;
};

export type WindowState = {
  windows: CleanWindow[];
  focusedKey: string | undefined;
};

export type MenuItem = {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  action?: () => void;
};

export type MenuEntry = MenuItem | { separator: true };

export type MenuDef = {
  id: string;
  label: string;
  logo?: boolean;
  items: MenuEntry[];
};

export type ToastItem = { id: number; text: string };

export type GridTile = { cls: string; name: string; hint: string };

export type LaidOutWindow = {
  win: CleanWindow;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  display: "none" | "flex" | "block";
  /** Minimized or hidden behind a minimized parent: report zero bounds. */
  zero: boolean;
};
