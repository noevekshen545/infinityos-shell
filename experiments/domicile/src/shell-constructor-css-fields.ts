/**
 * Descriptor table for the constructor's full CSS inspector.
 *
 * Keeping the metadata declarative means every CSS property is exposed in the
 * UI with the same input semantics and can be extended without duplicating
 * DOM-building code in the main constructor.
 */

import type { ScStyle } from "./shell-constructor-model";

export type StyleGroupId =
  | "layout"
  | "size"
  | "spacing"
  | "position"
  | "background"
  | "border"
  | "typography"
  | "effects";

export type StyleFieldKind = "text" | "number" | "range" | "color" | "select";

export type StyleField = {
  key: keyof ScStyle;
  kind: StyleFieldKind;
  group: StyleGroupId;
  labelRu: string;
  labelEn: string;
  min?: number;
  max?: number;
  step?: number;
  /** Multiplier between the stored value and the slider/number UI. */
  factor?: number;
  defaultValue?: number;
  placeholder?: string;
  options?: readonly (readonly [string, string, string])[];
};

export const STYLE_GROUPS: readonly {
  id: StyleGroupId;
  labelRu: string;
  labelEn: string;
  open: boolean;
}[] = [
  { id: "layout", labelRu: "Раскладка и flex / grid", labelEn: "Layout and flex / grid", open: true },
  { id: "size", labelRu: "Размеры", labelEn: "Size", open: false },
  { id: "spacing", labelRu: "Отступы", labelEn: "Spacing", open: false },
  { id: "position", labelRu: "Позиционирование", labelEn: "Positioning", open: false },
  { id: "background", labelRu: "Фон", labelEn: "Background", open: true },
  { id: "border", labelRu: "Границы и тени", labelEn: "Border and shadows", open: false },
  { id: "typography", labelRu: "Типографика", labelEn: "Typography", open: false },
  { id: "effects", labelRu: "Эффекты и поведение", labelEn: "Effects and behaviour", open: false },
];

const select = (
  key: keyof ScStyle,
  group: StyleGroupId,
  labelRu: string,
  labelEn: string,
  options: readonly (readonly [string, string, string])[],
): StyleField => ({ key, kind: "select", group, labelRu, labelEn, options });

const text = (
  key: keyof ScStyle,
  group: StyleGroupId,
  labelRu: string,
  labelEn: string,
  placeholder = "",
): StyleField => ({ key, kind: "text", group, labelRu, labelEn, placeholder });

const number = (
  key: keyof ScStyle,
  group: StyleGroupId,
  labelRu: string,
  labelEn: string,
  options: { min?: number; max?: number; step?: number; placeholder?: string; defaultValue?: number } = {},
): StyleField => ({ key, kind: "number", group, labelRu, labelEn, ...options });

const range = (
  key: keyof ScStyle,
  group: StyleGroupId,
  labelRu: string,
  labelEn: string,
  options: { min: number; max: number; step?: number; factor?: number; defaultValue?: number },
): StyleField => ({ key, kind: "range", group, labelRu, labelEn, ...options });

const color = (
  key: keyof ScStyle,
  group: StyleGroupId,
  labelRu: string,
  labelEn: string,
  placeholder = "",
): StyleField => ({ key, kind: "color", group, labelRu, labelEn, placeholder });

const displayOptions = [
  ["", "Авто / по типу", "Auto / by type"],
  ["flex", "flex", "flex"],
  ["inline-flex", "inline-flex", "inline-flex"],
  ["grid", "grid", "grid"],
  ["block", "block", "block"],
  ["inline-block", "inline-block", "inline-block"],
  ["none", "none", "none"],
] as const;

const alignOptions = [
  ["", "Авто", "Auto"],
  ["flex-start", "Начало", "Start"],
  ["center", "Центр", "Center"],
  ["flex-end", "Конец", "End"],
  ["space-between", "По краям", "Space between"],
  ["space-around", "Вокруг", "Space around"],
  ["space-evenly", "Равномерно", "Space evenly"],
] as const;

const stretchOptions = [
  ["", "Авто", "Auto"],
  ["stretch", "Растянуть", "Stretch"],
  ["flex-start", "Начало", "Start"],
  ["center", "Центр", "Center"],
  ["flex-end", "Конец", "End"],
  ["baseline", "Базовая линия", "Baseline"],
] as const;

export const STYLE_FIELDS: readonly StyleField[] = [
  // Layout
  select("display", "layout", "display", "display", displayOptions),
  select("flexDirection", "layout", "flex-direction", "flex-direction", [
    ["", "Авто", "Auto"],
    ["row", "row", "row"],
    ["row-reverse", "row-reverse", "row-reverse"],
    ["column", "column", "column"],
    ["column-reverse", "column-reverse", "column-reverse"],
  ]),
  select("flexWrap", "layout", "flex-wrap", "flex-wrap", [
    ["", "Авто", "Auto"],
    ["nowrap", "nowrap", "nowrap"],
    ["wrap", "wrap", "wrap"],
    ["wrap-reverse", "wrap-reverse", "wrap-reverse"],
  ]),
  select("justifyContent", "layout", "justify-content", "justify-content", alignOptions),
  select("alignItems", "layout", "align-items", "align-items", stretchOptions),
  select("alignContent", "layout", "align-content", "align-content", alignOptions),
  select("justifyItems", "layout", "justify-items", "justify-items", stretchOptions),
  select("alignSelf", "layout", "align-self", "align-self", stretchOptions),
  number("flexGrow", "layout", "flex-grow", "flex-grow", { min: 0, max: 20, step: 0.1, defaultValue: 0 }),
  number("flexShrink", "layout", "flex-shrink", "flex-shrink", { min: 0, max: 20, step: 0.1, defaultValue: 1 }),
  text("flexBasis", "layout", "flex-basis", "flex-basis", "auto / 120px / 20%"),
  number("order", "layout", "order", "order", { step: 1, defaultValue: 0 }),
  text("gridTemplateColumns", "layout", "grid-template-columns", "grid-template-columns", "repeat(3, 1fr)"),
  text("gridTemplateRows", "layout", "grid-template-rows", "grid-template-rows", "auto 1fr auto"),
  select("gridAutoFlow", "layout", "grid-auto-flow", "grid-auto-flow", [
    ["", "Авто", "Auto"],
    ["row", "row", "row"],
    ["column", "column", "column"],
    ["dense", "dense", "dense"],
    ["row dense", "row dense", "row dense"],
    ["column dense", "column dense", "column dense"],
  ]),

  // Size
  number("width", "size", "width", "width", { min: 0, step: 1, placeholder: "auto" }),
  number("height", "size", "height", "height", { min: 0, step: 1, placeholder: "auto" }),
  number("minWidth", "size", "min-width", "min-width", { min: 0, step: 1, placeholder: "auto" }),
  number("minHeight", "size", "min-height", "min-height", { min: 0, step: 1, placeholder: "auto" }),
  number("maxWidth", "size", "max-width", "max-width", { min: 0, step: 1, placeholder: "none" }),
  number("maxHeight", "size", "max-height", "max-height", { min: 0, step: 1, placeholder: "none" }),
  text("aspectRatio", "size", "aspect-ratio", "aspect-ratio", "16 / 9"),

  // Spacing
  number("margin", "spacing", "margin", "margin", { step: 1, placeholder: "0" }),
  number("marginTop", "spacing", "margin-top", "margin-top", { step: 1, placeholder: "auto / 0" }),
  number("marginRight", "spacing", "margin-right", "margin-right", { step: 1, placeholder: "auto / 0" }),
  number("marginBottom", "spacing", "margin-bottom", "margin-bottom", { step: 1, placeholder: "auto / 0" }),
  number("marginLeft", "spacing", "margin-left", "margin-left", { step: 1, placeholder: "auto / 0" }),
  number("padding", "spacing", "padding", "padding", { step: 1, placeholder: "0" }),
  number("paddingTop", "spacing", "padding-top", "padding-top", { step: 1, placeholder: "0" }),
  number("paddingRight", "spacing", "padding-right", "padding-right", { step: 1, placeholder: "0" }),
  number("paddingBottom", "spacing", "padding-bottom", "padding-bottom", { step: 1, placeholder: "0" }),
  number("paddingLeft", "spacing", "padding-left", "padding-left", { step: 1, placeholder: "0" }),
  number("gap", "spacing", "gap", "gap", { step: 1, placeholder: "0" }),
  number("rowGap", "spacing", "row-gap", "row-gap", { step: 1, placeholder: "auto" }),
  number("columnGap", "spacing", "column-gap", "column-gap", { step: 1, placeholder: "auto" }),

  // Position
  select("position", "position", "position", "position", [
    ["", "Авто", "Auto"],
    ["relative", "relative", "relative"],
    ["absolute", "absolute", "absolute"],
    ["fixed", "fixed", "fixed"],
    ["sticky", "sticky", "sticky"],
    ["static", "static", "static"],
  ]),
  number("top", "position", "top", "top", { step: 1, placeholder: "auto" }),
  number("right", "position", "right", "right", { step: 1, placeholder: "auto" }),
  number("bottom", "position", "bottom", "bottom", { step: 1, placeholder: "auto" }),
  number("left", "position", "left", "left", { step: 1, placeholder: "auto" }),
  number("zIndex", "position", "z-index", "z-index", { step: 1, defaultValue: 0 }),

  // Background
  color("background", "background", "background", "background", "rgba(...) / linear-gradient(...)"),
  text("backgroundImage", "background", "background-image", "background-image", "url(...) / gradient"),
  text("backgroundSize", "background", "background-size", "background-size", "cover / 100% 100%"),
  text("backgroundPosition", "background", "background-position", "background-position", "center"),
  select("backgroundRepeat", "background", "background-repeat", "background-repeat", [
    ["", "Авто", "Auto"],
    ["no-repeat", "no-repeat", "no-repeat"],
    ["repeat", "repeat", "repeat"],
    ["repeat-x", "repeat-x", "repeat-x"],
    ["repeat-y", "repeat-y", "repeat-y"],
    ["space", "space", "space"],
    ["round", "round", "round"],
  ]),
  select("backgroundBlendMode", "background", "background-blend-mode", "background-blend-mode", [
    ["", "Авто", "Auto"],
    ["normal", "normal", "normal"],
    ["multiply", "multiply", "multiply"],
    ["screen", "screen", "screen"],
    ["overlay", "overlay", "overlay"],
    ["darken", "darken", "darken"],
    ["lighten", "lighten", "lighten"],
  ]),

  // Border and shadows
  number("borderWidth", "border", "border-width", "border-width", { min: 0, max: 32, step: 1, placeholder: "0" }),
  select("borderStyle", "border", "border-style", "border-style", [
    ["", "Авто", "Auto"],
    ["solid", "solid", "solid"],
    ["dashed", "dashed", "dashed"],
    ["dotted", "dotted", "dotted"],
    ["double", "double", "double"],
    ["none", "none", "none"],
  ]),
  color("borderColor", "border", "border-color", "border-color", "rgba(255,255,255,0.12)"),
  number("radius", "border", "border-radius", "border-radius", { min: 0, max: 200, step: 1, placeholder: "0" }),
  number("radiusTopLeft", "border", "radius top-left", "radius top-left", { min: 0, max: 200, step: 1 }),
  number("radiusTopRight", "border", "radius top-right", "radius top-right", { min: 0, max: 200, step: 1 }),
  number("radiusBottomRight", "border", "radius bottom-right", "radius bottom-right", { min: 0, max: 200, step: 1 }),
  number("radiusBottomLeft", "border", "radius bottom-left", "radius bottom-left", { min: 0, max: 200, step: 1 }),
  text("shadow", "border", "box-shadow", "box-shadow", "0 20px 60px rgba(0,0,0,.4)"),

  // Typography
  color("color", "typography", "color", "color", "#eef2ff"),
  text("fontFamily", "typography", "font-family", "font-family", "Inter, sans-serif"),
  number("fontSize", "typography", "font-size", "font-size", { min: 1, max: 200, step: 1, placeholder: "auto" }),
  number("fontWeight", "typography", "font-weight", "font-weight", { min: 100, max: 900, step: 100, placeholder: "auto" }),
  number("lineHeight", "typography", "line-height", "line-height", { min: 0, max: 5, step: 0.05, placeholder: "auto" }),
  number("letterSpacing", "typography", "letter-spacing", "letter-spacing", { min: -20, max: 40, step: 0.1, placeholder: "0" }),
  select("textAlign", "typography", "text-align", "text-align", [
    ["", "Авто", "Auto"],
    ["left", "Слева", "Left"],
    ["center", "Центр", "Center"],
    ["right", "Справа", "Right"],
    ["justify", "По ширине", "Justify"],
  ]),
  select("textTransform", "typography", "text-transform", "text-transform", [
    ["", "Авто", "Auto"],
    ["none", "none", "none"],
    ["uppercase", "UPPERCASE", "UPPERCASE"],
    ["lowercase", "lowercase", "lowercase"],
    ["capitalize", "Capitalize", "Capitalize"],
  ]),
  select("whiteSpace", "typography", "white-space", "white-space", [
    ["", "Авто", "Auto"],
    ["normal", "normal", "normal"],
    ["nowrap", "nowrap", "nowrap"],
    ["pre", "pre", "pre"],
    ["pre-wrap", "pre-wrap", "pre-wrap"],
    ["pre-line", "pre-line", "pre-line"],
  ]),
  select("textOverflow", "typography", "text-overflow", "text-overflow", [
    ["", "Авто", "Auto"],
    ["clip", "clip", "clip"],
    ["ellipsis", "ellipsis", "ellipsis"],
  ]),
  select("overflowWrap", "typography", "overflow-wrap", "overflow-wrap", [
    ["", "Авто", "Auto"],
    ["normal", "normal", "normal"],
    ["break-word", "break-word", "break-word"],
    ["anywhere", "anywhere", "anywhere"],
  ]),
  text("textShadow", "typography", "text-shadow", "text-shadow", "0 2px 8px rgba(0,0,0,.5)"),

  // Effects
  range("opacity", "effects", "opacity", "opacity", { min: 0, max: 100, step: 1, factor: 100, defaultValue: 100 }),
  range("blur", "effects", "backdrop blur", "backdrop blur", { min: 0, max: 80, step: 1, defaultValue: 0 }),
  text("filter", "effects", "filter", "filter", "brightness(1.1) saturate(1.2)"),
  text("transform", "effects", "transform", "transform", "rotate(2deg) scale(1.02)"),
  text("transition", "effects", "transition", "transition", "all 180ms ease"),
  select("cursor", "effects", "cursor", "cursor", [
    ["", "Авто", "Auto"],
    ["default", "default", "default"],
    ["pointer", "pointer", "pointer"],
    ["text", "text", "text"],
    ["grab", "grab", "grab"],
    ["grabbing", "grabbing", "grabbing"],
    ["move", "move", "move"],
    ["not-allowed", "not-allowed", "not-allowed"],
  ]),
  select("mixBlendMode", "effects", "mix-blend-mode", "mix-blend-mode", [
    ["", "Авто", "Auto"],
    ["normal", "normal", "normal"],
    ["multiply", "multiply", "multiply"],
    ["screen", "screen", "screen"],
    ["overlay", "overlay", "overlay"],
    ["darken", "darken", "darken"],
    ["lighten", "lighten", "lighten"],
    ["difference", "difference", "difference"],
    ["exclusion", "exclusion", "exclusion"],
  ]),
  select("overflow", "effects", "overflow", "overflow", [
    ["", "Авто", "Auto"],
    ["visible", "visible", "visible"],
    ["hidden", "hidden", "hidden"],
    ["auto", "auto", "auto"],
    ["scroll", "scroll", "scroll"],
    ["clip", "clip", "clip"],
  ]),
  select("overflowX", "effects", "overflow-x", "overflow-x", [
    ["", "Авто", "Auto"],
    ["visible", "visible", "visible"],
    ["hidden", "hidden", "hidden"],
    ["auto", "auto", "auto"],
    ["scroll", "scroll", "scroll"],
    ["clip", "clip", "clip"],
  ]),
  select("overflowY", "effects", "overflow-y", "overflow-y", [
    ["", "Авто", "Auto"],
    ["visible", "visible", "visible"],
    ["hidden", "hidden", "hidden"],
    ["auto", "auto", "auto"],
    ["scroll", "scroll", "scroll"],
    ["clip", "clip", "clip"],
  ]),
];
