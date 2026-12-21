import type { BuiltinApp, BuiltinIcon, GridTile } from "./types";

export const SHORTCUT = "⌘";

export const ICON_TINTS: Record<BuiltinIcon, string> = {
  cursor: "linear-gradient(145deg, #5db2ff 0%, #2563eb 55%, #1b3f9e 100%)",
  notes: "linear-gradient(145deg, #ffe98a 0%, #f3c744 55%, #d39b1f 100%)",
  trash: "linear-gradient(145deg, #dbe6f4 0%, #a9b9cd 55%, #7f91a8 100%)",
  launcher: "linear-gradient(145deg, #8fc5ff 0%, #4a7de0 55%, #3555b6 100%)",
  disk: "linear-gradient(145deg, #e2e9f3 0%, #b6c3d6 55%, #8c9cb3 100%)",
  about: "linear-gradient(145deg, #9bd3ff 0%, #5f93f0 55%, #365bb5 100%)",
  app: "linear-gradient(145deg, #c9d6e8 0%, #9aaec9 55%, #7388a5 100%)",
};

export const BUILTIN_APPS: readonly BuiltinApp[] = [
  {
    kind: "builtin",
    id: "cursor",
    name: "Cursor Lab",
    comment: "Test every native cursor shape",
    icon: "cursor",
    keywords: "cursor pointer hover test lab",
  },
  {
    kind: "builtin",
    id: "notes",
    name: "Notes",
    comment: "Plain text notes and selection test",
    icon: "notes",
    keywords: "notes text editor write",
  },
  {
    kind: "builtin",
    id: "launcher",
    name: "Launcher",
    comment: "Search applications",
    icon: "launcher",
    keywords: "launcher spotlight search applications",
  },
  {
    kind: "builtin",
    id: "trash",
    name: "Trash",
    comment: "Empty",
    icon: "trash",
    keywords: "trash bin delete",
  },
];

export const CURSOR_TILES: readonly GridTile[] = [
  { cls: "cursor-default", name: "Default", hint: "Arrow" },
  { cls: "cursor-pointer", name: "Pointer", hint: "Links & buttons" },
  { cls: "cursor-text", name: "Text", hint: "Editable text" },
  { cls: "cursor-vertical-text", name: "Vertical text", hint: "Columns" },
  { cls: "cursor-crosshair", name: "Crosshair", hint: "Precision" },
  { cls: "cursor-move", name: "Move", hint: "Dragging" },
  { cls: "cursor-grab", name: "Grab", hint: "Open hand" },
  { cls: "cursor-grabbing", name: "Grabbing", hint: "Closed hand" },
  { cls: "cursor-not-allowed", name: "Not allowed", hint: "Blocked" },
  { cls: "cursor-help", name: "Help", hint: "Question mark" },
  { cls: "cursor-wait", name: "Wait", hint: "Busy" },
  { cls: "cursor-progress", name: "Progress", hint: "Working" },
  { cls: "cursor-zoom-in", name: "Zoom in", hint: "Magnify" },
  { cls: "cursor-zoom-out", name: "Zoom out", hint: "Shrink" },
  { cls: "cursor-ew-resize", name: "EW resize", hint: "Horizontal" },
  { cls: "cursor-ns-resize", name: "NS resize", hint: "Vertical" },
  { cls: "cursor-nwse-resize", name: "NWSE resize", hint: "Diagonal" },
  { cls: "cursor-nesw-resize", name: "NESW resize", hint: "Diagonal" },
  { cls: "cursor-cell", name: "Cell", hint: "Spreadsheet" },
  { cls: "cursor-copy", name: "Copy", hint: "Duplicate" },
  { cls: "cursor-alias", name: "Alias", hint: "Shortcut" },
  { cls: "cursor-context-menu", name: "Context menu", hint: "Right click" },
];

export const BUILTIN_BY_ID: ReadonlyMap<string, BuiltinApp> = new Map(
  BUILTIN_APPS.map((app) => [app.id, app]),
);
