import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import {
  angleDeltaDeg,
  composeTransform,
  defaultTransform,
  normalizeRect,
  pointsToAttr,
  pointsToPath,
  regularPolygonPoints,
  resizeRect,
  ringPoints,
  snapResizeRect,
  snapRect,
  splitTransformString,
  starPoints,
  transformToCss,
  worldDeltaToLocal,
  type Rect,
} from "../src/inspector-geometry";
import {
  DEFAULT_POINT_SIZE,
  addLayer,
  addLayerVertex,
  cloneEditorDocument,
  createEditorLayer,
  deleteLayerVertex,
  duplicateLayers,
  EditorHistory,
  exportEditorProject,
  findLayer,
  groupLayers,
  mergeLayerPatch,
  normalisePointSizes,
  parseEditorProject,
  readEditorDocument,
  removeLayers,
  reorderLayers,
  resizeLayer,
  sanitizeEditorDocument,
  sanitizeEditorLayer,
  sanitizeHostBinding,
  setEditorScope,
  setEllipseShape,
  setLayerZ,
  setPolygonShape,
  setStarShape,
  syncLayerToHostRect,
  ungroupLayers,
  updateLayerPointSize,
  updateLayerVertex,
  writeEditorDocument,
  type EditorDocument,
  type EditorSnapshot,
} from "../src/inspector-editor-model";
import {
  sanitizeDataUrl,
  sanitizePathData,
  sanitizeSvg,
  svgToDataUrl,
} from "../src/inspector-sanitize";
import { setInspectorScope } from "../src/inspector";

const fakeStorage = (): Storage => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string): string | null => values.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      values.set(key, value);
    },
    removeItem: (key: string): void => {
      values.delete(key);
    },
    clear: (): void => values.clear(),
    key: (index: number): string | null => [...values.keys()][index] ?? null,
    get length(): number {
      return values.size;
    },
  } as Storage;
};

const withDom = (run: () => void): void => {
  const window = new Window({ url: "https://infinityos.local/" });
  const storage = fakeStorage();
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const setGlobal = (name: string, value: unknown): void => {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  };
  setGlobal("window", window);
  setGlobal("document", window.document);
  setGlobal("DOMParser", window.DOMParser);
  setGlobal("localStorage", storage);
  try {
    run();
  } finally {
    for (const [name, descriptor] of previous) {
      if (descriptor === undefined) {
        delete (globalThis as Record<string, unknown>)[name];
      } else {
        Object.defineProperty(globalThis, name, descriptor);
      }
    }
    window.close();
  }
};

const tinyPng =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const sampleSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,5 95,95 5,95" fill="#7aa2ff"/></svg>';

test("star generator supports 3..128 points and honours the inner ratio", () => {
  const five = starPoints(5, 0.45, 200, 100);
  assert.equal(five.length, 10);
  // First outer vertex points up at the top-centre of the box.
  assert.ok(Math.abs((five[0]?.x ?? 0) - 100) < 0.01);
  assert.ok(Math.abs(five[0]?.y ?? 1) < 0.01);
  const twenty = starPoints(20, 0.5, 200, 200);
  assert.equal(twenty.length, 40);
  const firstOuter = twenty[0];
  const firstInner = twenty[1];
  assert.ok(firstOuter !== undefined && firstInner !== undefined);
  const cx = 100;
  const cy = 100;
  const outerDistance = Math.hypot(firstOuter.x - cx, firstOuter.y - cy);
  const innerDistance = Math.hypot(firstInner.x - cx, firstInner.y - cy);
  assert.ok(Math.abs(innerDistance / outerDistance - 0.5) < 0.02);
  // Extreme counts clamp to the documented bounds.
  assert.equal(starPoints(1, 0.5, 100, 100).length, 6);
  assert.equal(starPoints(500, 0.5, 100, 100).length, 256);
  // Stretched rectangular boxes are honoured.
  const wide = starPoints(5, 0.45, 400, 100);
  assert.ok(Math.abs((wide[0]?.x ?? 0) - 200) < 0.01);
  assert.ok(Math.abs((wide[0]?.y ?? 1) - 0) < 0.01);
});

test("polygon, ellipse and point path helpers produce editable geometry", () => {
  const hexagon = regularPolygonPoints(6, 120, 120);
  assert.equal(hexagon.length, 6);
  assert.equal(regularPolygonPoints(3, 100, 100).length, 3);
  assert.equal(pointsToAttr([{ x: 1.234, y: 5.678 }, { x: 2, y: 3 }]), "1.23,5.68 2,3");
  assert.equal(pointsToPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 8 }]), "M 0 0 L 10 0 L 5 8 Z");
  assert.equal(pointsToPath([{ x: 0, y: 0 }, { x: 10, y: 0 }], false), "M 0 0 L 10 0");
});

test("rectangles normalize, move and resize from every handle", () => {
  const rect: Rect = { x: 100, y: 100, width: 200, height: 100 };
  assert.deepEqual(normalizeRect(50, 80, 10, 20), { x: 10, y: 20, width: 40, height: 60 });
  // East/south drag grows width and height without moving the origin.
  assert.deepEqual(resizeRect(rect, "se", 50, 30), { x: 100, y: 100, width: 250, height: 130 });
  // West/north drag moves the origin and keeps the opposite corner fixed.
  const fromWest = resizeRect(rect, "nw", -20, -10);
  assert.deepEqual(fromWest, { x: 80, y: 90, width: 220, height: 110 });
  assert.equal(fromWest.x + fromWest.width, 300);
  assert.equal(fromWest.y + fromWest.height, 200);
  // Minimum size is enforced.
  const tiny = resizeRect(rect, "se", -500, -500, { minSize: 16 });
  assert.equal(tiny.width, 16);
  assert.equal(tiny.height, 16);
  // Shift-aspect corners lock the ratio.
  const aspect = resizeRect(rect, "se", 100, 0, { keepAspect: true });
  assert.ok(Math.abs(aspect.width / aspect.height - 2) < 0.001);
  assert.ok(aspect.width > 200);
  // Alt-style resizing stays centred.
  const centered = resizeRect(rect, "se", 40, 20, { fromCenter: true });
  assert.equal(centered.x + centered.width / 2, 200);
  assert.equal(centered.y + centered.height / 2, 150);
  assert.equal(centered.width, 280);
  // Rotated resize keeps the opposite anchor fixed in world space.
  const rotatedBase: Rect = { x: 100, y: 100, width: 200, height: 100 };
  const rotated = resizeRect(rotatedBase, "se", 40, 0, { rotation: 90 });
  const oldCenter = { x: 200, y: 150 };
  // Opposite anchor is the top-left corner of the unrotated box; at 90° it maps to the top-right of the world box.
  const oldAnchorLocal = { x: 100 - oldCenter.x, y: 100 - oldCenter.y };
  const oldAnchorWorld = {
    x: oldCenter.x - oldAnchorLocal.y,
    y: oldCenter.y + oldAnchorLocal.x,
  };
  const newCenter = { x: rotated.x + rotated.width / 2, y: rotated.y + rotated.height / 2 };
  const newAnchorLocal = { x: rotated.x - newCenter.x, y: rotated.y - newCenter.y };
  const newAnchorWorld = {
    x: newCenter.x - newAnchorLocal.y,
    y: newCenter.y + newAnchorLocal.x,
  };
  assert.ok(Math.abs(oldAnchorWorld.x - newAnchorWorld.x) < 0.05);
  assert.ok(Math.abs(oldAnchorWorld.y - newAnchorWorld.y) < 0.05);
});

test("transform strings round-trip and preserve trailing base matrices", () => {
  const state = {
    ...defaultTransform(),
    translateX: 12,
    translateY: -8,
    rotation: 30,
    scaleX: 1.5,
    scaleY: 0.5,
    skewX: 10,
    skewY: -5,
  };
  const css = transformToCss(state);
  const parsed = splitTransformString(css);
  assert.deepEqual(parsed.base, "");
  assert.deepEqual(parsed.state, state);
  assert.equal(transformToCss(defaultTransform()), "");
  const withBase = composeTransform({ translateX: 10, rotation: 15 }, "matrix(1, 0, 0, 1, -50, 0)");
  const split = splitTransformString(withBase);
  assert.equal(split.base, "matrix(1, 0, 0, 1, -50, 0)");
  assert.equal(split.state.translateX, 10);
  assert.equal(split.state.rotation, 15);
  // A bare computed matrix is kept as base with neutral editable state.
  const bare = splitTransformString("matrix(1, 0, 0, 1, -50, 0)");
  assert.equal(bare.base, "matrix(1, 0, 0, 1, -50, 0)");
  assert.equal(bare.state.translateX, 0);
  assert.equal(bare.state.scaleX, 1);
  assert.ok(Math.abs(angleDeltaDeg(350, 10) - 20) < 0.001);
  assert.ok(Math.abs(angleDeltaDeg(10, 350) + 20) < 0.001);
});

test("world deltas convert into rotated/scaled/zoomed layer space", () => {
  const local = worldDeltaToLocal(90, 0, { rotation: 90, scaleX: 2, scaleY: 1, zoom: 3 });
  // 90px world at zoom 3 = 30 world units; rotating back by -90° points up
  // in the local frame (local (0,-30) rotated +90° gives world (30,0)).
  assert.ok(Math.abs(local.x) < 0.001);
  assert.ok(Math.abs(local.y + 30) < 0.001);
  const scaled = worldDeltaToLocal(20, 0, { scaleX: 2, zoom: 1 });
  assert.equal(scaled.x, 10);
});

test("snapping aligns edges/centres to targets and grid, reporting guides", () => {
  const moving: Rect = { x: 103, y: 50, width: 100, height: 60 };
  const target: Rect = { x: 300, y: 50, width: 100, height: 80 };
  // Right edge at 203 is far from target left 300, but grid and viewport
  // centre (640/2=320) can still apply. Force an edge alignment first.
  const nearTarget: Rect = { x: 197, y: 40, width: 100, height: 40 };
  const aligned = snapRect(nearTarget, { targets: [target], threshold: 6, gridSize: 0 });
  assert.equal(aligned.rect.x, 200);
  assert.deepEqual(aligned.guidesX, [300]);
  // Grid snapping.
  const gridSnapped = snapRect({ x: 13, y: 19, width: 20, height: 20 }, { gridSize: 8, threshold: 6 });
  // Nearest lines are the centre candidates: 13+10=23 -> 24 (x=14),
  // 19+10=29 -> 32 (y=22) versus edge candidates at +3/-3.
  assert.equal(gridSnapped.rect.x, 14);
  assert.equal(gridSnapped.rect.y, 20);
  assert.equal(gridSnapped.snappedX, true);
  // Resize only snaps edges controlled by the handle, keeping the anchor.
  const resized = snapResizeRect(
    { x: 100, y: 100, width: 100, height: 80 },
    "e",
    { targets: [{ x: 200, y: 0, width: 10, height: 300 }], threshold: 5, gridSize: 0 },
  );
  assert.equal(resized.rect.x, 100);
  assert.equal(resized.rect.x + resized.rect.width, 200);
  assert.deepEqual(resized.guidesX, [200]);
  const west = snapResizeRect(
    { x: 102, y: 100, width: 100, height: 80 },
    "w",
    { targets: [{ x: 100, y: 0, width: 10, height: 300 }], threshold: 5, gridSize: 0 },
  );
  assert.equal(west.rect.x, 100);
  assert.equal(west.rect.x + west.rect.width, 202);
});

test("layer model converts panels into stars/polygons and edits vertices", () => {
  let doc: EditorDocument = { version: 1, layers: [], grid: { visible: true, snap: true, size: 8, threshold: 6 } };
  const panel = createEditorLayer("panel", { x: 10, y: 20, width: 200, height: 200 }, { id: "panel-1", name: "Card" });
  doc = addLayer(doc, panel);
  // 20-point star from the rectangular panel.
  doc = setStarShape(doc, "panel-1", 20, 0.5);
  const star = findLayer(doc, "panel-1");
  assert.ok(star !== undefined);
  assert.equal(star.kind, "star");
  assert.equal(star.points.length, 40);
  assert.deepEqual(star.star, { points: 20, innerRatio: 0.5 });
  // Vertex edit clamps to the layer box.
  doc = updateLayerVertex(doc, "panel-1", 0, { x: -20, y: 999 });
  const edited = findLayer(doc, "panel-1");
  assert.deepEqual(edited?.points[0], { x: 0, y: 200 });
  // Insert a midpoint between vertex 0 and 1, then delete it again.
  doc = addLayerVertex(doc, "panel-1", 0);
  const inserted = findLayer(doc, "panel-1");
  assert.equal(inserted?.points.length, 41);
  const midpoint = inserted?.points[1];
  const before = inserted?.points[0];
  const after = inserted?.points[2];
  assert.ok(midpoint !== undefined && before !== undefined && after !== undefined);
  assert.ok(Math.abs(midpoint.x - (before.x + after.x) / 2) < 0.05);
  doc = deleteLayerVertex(doc, "panel-1", 1);
  assert.equal(findLayer(doc, "panel-1")?.points.length, 40);
  // Deleting below the minimum is refused for shapes.
  const triangle = createEditorLayer("polygon", { width: 100, height: 100 }, { id: "tri-1", points: regularPolygonPoints(3, 100, 100) });
  let triDoc = addLayer({ ...doc, layers: [] }, triangle);
  triDoc = deleteLayerVertex(triDoc, "tri-1", 0);
  assert.equal(findLayer(triDoc, "tri-1")?.points.length, 3);
  // Regular polygon conversion uses the requested side count.
  doc = setPolygonShape(doc, "panel-1", 7);
  const polygon = findLayer(doc, "panel-1");
  assert.equal(polygon?.kind, "polygon");
  assert.equal(polygon?.points.length, 7);
  // Ellipse outline becomes an editable 40-point polygon.
  doc = setEllipseShape(doc, "panel-1");
  assert.equal(findLayer(doc, "panel-1")?.points.length, 40);
});

test("resizing point layers scales vertices proportionally", () => {
  const star = createEditorLayer("star", { x: 0, y: 0, width: 100, height: 100 });
  const resized = resizeLayer(star, { width: 200, height: 50 });
  assert.equal(resized.width, 200);
  assert.equal(resized.height, 50);
  const before = star.points[0];
  const after = resized.points[0];
  assert.ok(before !== undefined && after !== undefined);
  assert.ok(Math.abs(after.x - before.x * 2) < 0.05);
  assert.ok(Math.abs(after.y - before.y * 0.5) < 0.05);
});

test("SVG and image sanitizers strip scripts, handlers and unsafe URLs", () => {
  withDom(() => {
    const dirty =
      '<svg viewBox="0 0 100 100" onload="alert(1)"><script>alert(2)</script><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject><a href="javascript:alert(3)"><polygon points="10,10 90,10 50,90" fill="url(#grad)" onclick="boom()"/></a><defs><linearGradient id="grad"><stop offset="0" stop-color="#fff"/></linearGradient></defs><use href="https://evil.example/x.svg#a"/><text x="10" y="20" style="background:url(javascript:alert(4))">Hi</text></svg>';
    const clean = sanitizeSvg(dirty);
    assert.ok(clean !== null);
    assert.ok(!/script/i.test(clean));
    assert.ok(!/onload|onclick/i.test(clean));
    assert.ok(!/foreignObject/i.test(clean));
    assert.ok(!/javascript:/i.test(clean));
    assert.ok(!/https:\/\/evil/i.test(clean));
    assert.ok(!/<a[\s>]/i.test(clean));
    assert.ok(!/style=/i.test(clean));
    assert.match(clean, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(clean, /viewBox="0 0 100 100"/);
    assert.match(clean, /<polygon[^>]*points="10,10 90,10 50,90"/);
    assert.match(clean, /<linearGradient id="grad"/);
    assert.match(clean, /fill="url\(#grad\)"/);
    assert.equal(sanitizeSvg("not svg at all"), null);
    assert.equal(sanitizeSvg('<svg><g><circle r="4" fill="red"/></g></svg>') !== null, true);
    assert.equal(sanitizeSvg('<svg width="80" height="40"><rect width="80" height="40"/></svg>')?.includes('viewBox="0 0 80 40"'), true);
  });
});

test("data URL and path sanitizers reject dangerous payloads and accept images", () => {
  withDom(() => {
    assert.equal(sanitizeDataUrl(tinyPng), tinyPng);
    assert.equal(sanitizeDataUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeDataUrl("data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="), null);
    assert.equal(sanitizeDataUrl("data:image/png;base64,AAAA"), null);
    const encoded = svgToDataUrl(sampleSvg);
    const roundTripped = sanitizeDataUrl(encoded);
    assert.ok(roundTripped !== null);
    assert.match(decodeURIComponent(roundTripped), /<polygon/);
    assert.match(decodeURIComponent(roundTripped), /viewBox="0 0 100 100"/);
    const dirtySvgUrl = svgToDataUrl('<svg onload="alert(1)"><script>alert(1)</script><circle r="5"/></svg>');
    const cleanedUrl = sanitizeDataUrl(dirtySvgUrl);
    assert.ok(cleanedUrl !== null);
    assert.ok(!/script|onload/i.test(decodeURIComponent(cleanedUrl)));
    assert.equal(sanitizePathData("M 10 10 L 20 20 Z"), "M 10 10 L 20 20 Z");
    assert.equal(sanitizePathData("M 0 0 <script>"), "");
    assert.equal(sanitizePathData("alert(1)"), "");
    assert.equal(sanitizePathData("L 10 10"), "");
  });
});

test("layer patches validate SVG, paths and image URLs", () => {
  withDom(() => {
    const svgLayer = createEditorLayer("svg", { width: 100, height: 100 }, { id: "svg-1", svg: sampleSvg });
    assert.equal(mergeLayerPatch(svgLayer, { svg: '<svg onload="x"><script>x</script><rect width="5" height="5"/></svg>' })?.svg.includes("script"), false);
    assert.equal(mergeLayerPatch(svgLayer, { svg: "<div>not svg</div>" }), null);
    const pathLayer = createEditorLayer("path", { width: 100, height: 100 }, { id: "path-1", pathData: "M 0 0 L 50 50 Z" });
    assert.equal(mergeLayerPatch(pathLayer, { pathData: "M 0 0 L 10 10 Z" })?.pathData, "M 0 0 L 10 10 Z");
    assert.equal(mergeLayerPatch(pathLayer, { pathData: "M 0 0 <script>" }), null);
    const imageLayer = createEditorLayer("image", { width: 100, height: 100 }, { id: "img-1", src: tinyPng });
    assert.equal(mergeLayerPatch(imageLayer, { src: "data:text/html;base64,AAAA" }), null);
    assert.equal(mergeLayerPatch(imageLayer, { src: tinyPng })?.src, tinyPng);
    const star = createEditorLayer("star");
    const patched = mergeLayerPatch(star, { opacity: 3, scaleX: 0.5, origin: "0 0", fill: "#ff0000" });
    assert.equal(patched?.opacity, 1);
    assert.equal(patched?.scaleX, 0.5);
    assert.equal(patched?.origin, "0 0");
    assert.equal(patched?.fill, "#ff0000");
  });
});

test("editor documents persist per scope and drop malicious layers", () => {
  withDom(() => {
    setEditorScope("default");
    setInspectorScope("default");
    let doc = { version: 1 as const, layers: [] as ReturnType<typeof createEditorLayer>[], grid: { visible: true, snap: true, size: 8, threshold: 6 } };
    const star = createEditorLayer("star", { x: 100, y: 80, width: 240, height: 240 }, { id: "star-1", name: "Star 20" });
    const panel = createEditorLayer("panel", { x: 20, y: 30, width: 300, height: 180 }, { id: "panel-1", name: "Panel", band: "below" });
    const image = createEditorLayer("image", { x: 40, y: 50, width: 120, height: 90 }, { id: "img-1", src: tinyPng, name: "Pixel" });
    doc = addLayer(doc, star);
    doc = addLayer(doc, panel);
    doc = addLayer(doc, image);
    assert.deepEqual(readEditorDocument(), { version: 1, layers: [], grid: { visible: true, snap: true, size: 8, threshold: 6 } });
    assert.equal(writeEditorDocument(doc), true);
    const restored = readEditorDocument();
    assert.equal(restored.layers.length, 3);
    assert.deepEqual(restored.layers.map((layer) => layer.id), ["star-1", "panel-1", "img-1"]);
    assert.equal(restored.layers.find((layer) => layer.id === "star-1")?.points.length, 10);
    assert.equal(restored.layers.find((layer) => layer.id === "panel-1")?.band, "below");
    assert.equal(restored.layers.find((layer) => layer.id === "img-1")?.src, tinyPng);
    // Scoped keys are isolated from the default scope.
    setInspectorScope("minimal");
    assert.equal(readEditorDocument().layers.length, 0);
    assert.equal(writeEditorDocument({ ...doc, layers: [star] }), true);
    assert.equal(readEditorDocument().layers.length, 1);
    setInspectorScope("default");
    assert.equal(readEditorDocument().layers.length, 3);
    // Malicious layers are dropped while safe ones survive.
    const sanitized = sanitizeEditorDocument({
      version: 1,
      grid: { visible: false, snap: false, size: 16, threshold: 4 },
      layers: [
        { ...star, id: "star-ok", zIndex: 4 },
        { ...image, id: "img-bad", src: "javascript:alert(1)", zIndex: 2 },
        { ...image, id: "img-bad2", src: "data:text/html;base64,AAA", zIndex: 1 },
      ],
    });
    assert.equal(sanitized.layers.length, 1);
    assert.equal(sanitized.layers[0]?.id, "star-ok");
    assert.equal(sanitized.layers[0]?.zIndex, 1);
    assert.deepEqual(sanitized.grid, { visible: false, snap: false, size: 16, threshold: 4 });
    assert.equal(sanitizeEditorLayer({ kind: "nope" }), null);
  });
});

test("project export/import round-trips layers and inspector rules", () => {
  withDom(() => {
    setInspectorScope("default");
    setEditorScope("default");
    let doc: EditorDocument = {
      version: 1,
      layers: [],
      grid: { visible: true, snap: true, size: 8, threshold: 6 },
    };
    doc = addLayer(doc, createEditorLayer("polygon", { x: 5, y: 6, width: 100, height: 100 }, { id: "poly-1", points: regularPolygonPoints(8, 100, 100) }));
    doc = addLayer(doc, createEditorLayer("svg", { x: 0, y: 0, width: 120, height: 120 }, { id: "svg-1", svg: sampleSvg }));
    const rules = {
      ".panel": { style: { "border-radius": "22px" }, text: "Hello", hidden: true },
    };
    const json = exportEditorProject(doc, rules);
    const parsed = parseEditorProject(json);
    assert.ok(parsed !== null);
    assert.equal(parsed.document.layers.length, 2);
    assert.deepEqual(parsed.rules, rules);
    assert.equal(parsed.document.layers.find((layer) => layer.id === "poly-1")?.points.length, 8);
    assert.match(parsed.document.layers.find((layer) => layer.id === "svg-1")?.svg ?? "", /<polygon/);
    assert.equal(parseEditorProject("not json"), null);
    assert.equal(parseEditorProject("{}"), null);
    // Importing a project with a malicious image drops the unsafe layer.
    const poisoned = JSON.stringify({
      format: "infinityos-inspector-project",
      version: 1,
      document: {
        version: 1,
        layers: [
          { id: "bad-1", kind: "image", src: "javascript:alert(1)" },
          { id: "good-1", kind: "star", width: 100, height: 100 },
        ],
      },
      rules: {},
    });
    const safe = parseEditorProject(poisoned);
    assert.equal(safe?.document.layers.length, 1);
    assert.equal(safe?.document.layers[0]?.id, "good-1");
    // Bare legacy documents are accepted too.
    const bare = parseEditorProject(JSON.stringify({ version: 1, layers: [{ id: "b1", kind: "rect" }] }));
    assert.equal(bare?.document.layers.length, 1);
  });
});

test("layer ordering, grouping, duplication and removal keep z-order consistent", () => {
  let doc: EditorDocument = {
    version: 1,
    layers: [],
    grid: { visible: true, snap: true, size: 8, threshold: 6 },
  };
  for (const id of ["a", "b", "c", "d"]) {
    doc = addLayer(doc, createEditorLayer("panel", { x: 0, y: 0, width: 50, height: 50 }, { id, name: id }));
  }
  const ids = (value: EditorDocument): string[] => value.layers.map((layer) => layer.id);
  assert.deepEqual(ids(doc), ["a", "b", "c", "d"]);
  assert.deepEqual(ids(doc = reorderLayers(doc, ["a"], "front")), ["b", "c", "d", "a"]);
  assert.deepEqual(ids(doc = reorderLayers(doc, ["a"], "backward")), ["b", "c", "a", "d"]);
  assert.deepEqual(ids(doc = reorderLayers(doc, ["b"], "forward")), ["c", "b", "a", "d"]);
  assert.deepEqual(ids(doc = reorderLayers(doc, ["b"], "back")), ["b", "c", "a", "d"]);
  assert.deepEqual(ids(doc = setLayerZ(doc, "d", 1)), ["d", "b", "c", "a"]);
  assert.equal(doc.layers[0]?.zIndex, 1);
  assert.equal(doc.layers[3]?.zIndex, 4);
  doc = groupLayers(doc, ["d", "b"]);
  const grouped = doc.layers.find((layer) => layer.id === "d");
  assert.ok(grouped?.groupId !== null && grouped?.groupId !== undefined);
  assert.equal(doc.layers.find((layer) => layer.id === "c")?.groupId, null);
  doc = ungroupLayers(doc, ["d"]);
  assert.equal(doc.layers.find((layer) => layer.id === "d")?.groupId, null);
  const duplicated = duplicateLayers(doc, ["d", "b"]);
  assert.equal(duplicated.newIds.length, 2);
  assert.equal(duplicated.doc.layers.length, 6);
  assert.deepEqual(duplicated.doc.layers.map((layer) => layer.zIndex), [1, 2, 3, 4, 5, 6]);
  const removed = removeLayers(duplicated.doc, doubledIds(duplicated.newIds));
  assert.equal(removed.layers.length, 4);
  assert.deepEqual(removed.layers.map((layer) => layer.zIndex), [1, 2, 3, 4]);
});

const doubledIds = (ids: string[]): string[] => ids.slice();

test("snapshot history undoes/redoes and discards the redo branch on new edits", () => {
  let doc: EditorDocument = {
    version: 1,
    layers: [],
    grid: { visible: true, snap: true, size: 8, threshold: 6 },
  };
  doc = addLayer(doc, createEditorLayer("panel", { x: 10, y: 10, width: 100, height: 80 }, { id: "p1" }));
  const history = new EditorHistory<EditorSnapshot>(3);
  const snapshot = (): EditorSnapshot => ({ document: cloneEditorDocument(doc), selectedIds: ["p1"] });
  // Move step 1
  history.record(snapshot());
  doc = { ...doc, layers: doc.layers.map((layer) => ({ ...layer, x: 50 })) };
  // Move step 2
  history.record(snapshot());
  doc = { ...doc, layers: doc.layers.map((layer) => ({ ...layer, x: 90 })) };
  const current = snapshot();
  const undone = history.undo(current);
  assert.ok(undone !== undefined);
  assert.equal(undone.document.layers[0]?.x, 50);
  const undoneTwice = history.undo(undone);
  assert.ok(undoneTwice !== undefined);
  assert.equal(undoneTwice.document.layers[0]?.x, 10);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  const redone = history.redo(undoneTwice);
  assert.ok(redone !== undefined);
  assert.equal(redone.document.layers[0]?.x, 50);
  // New edit clears the remaining redo branch.
  history.record(redone);
  assert.equal(history.canRedo, false);
  // History capacity trims the oldest entries.
  for (let index = 0; index < 10; index += 1) history.record(redone);
  assert.equal(history.undoSize, 3);
  history.clear();
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
});

test("drag/resize state helpers keep layer geometry consistent", () => {
  let doc: EditorDocument = {
    version: 1,
    layers: [],
    grid: { visible: true, snap: true, size: 8, threshold: 6 },
  };
  doc = addLayer(doc, createEditorLayer("star", { x: 40, y: 60, width: 120, height: 120 }, { id: "s1" }));
  // Simulate a drag with grid snapping applied to the primary box.
  const base = findLayer(doc, "s1");
  assert.ok(base !== undefined);
  const moved = snapRect(
    { x: base.x + 13, y: base.y - 5, width: base.width, height: base.height },
    { gridSize: 8, threshold: 6, targets: [{ x: 200, y: 0, width: 100, height: 100 }] },
  );
  doc = { ...doc, layers: doc.layers.map((layer) => (layer.id === "s1" ? { ...layer, x: moved.rect.x, y: moved.rect.y } : layer)) };
  // The centre x (53 + 60 = 113) snaps to 112, moving the box to x=52;
  // the top edge y=55 snaps to 56.
  assert.equal(findLayer(doc, "s1")?.x, 52);
  assert.equal(findLayer(doc, "s1")?.y, 56);
  // Simulate a resize starting from a cloned base layer.
  const resized = resizeLayer(base, resizeRect({ x: base.x, y: base.y, width: base.width, height: base.height }, "se", 24, 16));
  const sealed = snapResizeRect(
    { x: resized.x, y: resized.y, width: resized.width, height: resized.height },
    "se",
    { gridSize: 8, threshold: 6 },
  );
  const finalLayer = resizeLayer(base, sealed.rect);
  assert.equal(finalLayer.width, 144);
  // Bottom edge (60 + 136 = 196) snaps to the 8px grid at 200 -> height 140.
  assert.equal(finalLayer.height, 140);
  assert.ok((finalLayer.points[0]?.x ?? 0) > (base.points[0]?.x ?? 0));
  // Undo stack snapshot restores pre-drag coordinates.
  const preDrag = cloneEditorDocument(doc);
  assert.equal(findLayer(preDrag, "s1")?.x, 52);
});

test("inspector scope switch routes the editor storage to the same design", () => {
  withDom(() => {
    setEditorScope("default");
    setInspectorScope("glass");
    assert.equal(writeEditorDocument({ version: 1, layers: [createEditorLayer("rect", {}, { id: "g1" })], grid: { visible: true, snap: true, size: 8, threshold: 6 } }), true);
    assert.equal(readEditorDocument().layers[0]?.id, "g1");
    setInspectorScope("default");
    assert.equal(readEditorDocument().layers.length, 0);
    setInspectorScope("glass");
    assert.equal(readEditorDocument().layers.length, 1);
  });
});

test("point layers carry editable per-point sizes and follow a pinned host surface", () => {
  const grid = { visible: true, snap: true, size: 8, threshold: 6 };
  const host = {
    selector: ".panel.panel-top",
    label: "Панель",
    x: 100,
    y: 20,
    width: 400,
    height: 50,
  };
  assert.deepEqual(sanitizeHostBinding(host), host);
  assert.equal(sanitizeHostBinding({ ...host, selector: "" }), null);
  assert.equal(sanitizeHostBinding({ ...host, width: 0 }), null);
  assert.deepEqual(normalisePointSizes([8], 3), [8, 8, 8]);
  assert.deepEqual(normalisePointSizes([1, 999], 2), [2, 256]);

  const ring = ringPoints(6, 200, 100, 10);
  assert.equal(ring.length, 6);
  assert.equal(ringPoints(1, 200, 100, 10)[0]?.x, 100);
  assert.equal(ringPoints(2, 200, 100, 10)[0]?.x, 10);

  let doc: EditorDocument = { version: 1, layers: [], grid };
  const points = createEditorLayer(
    "points",
    { x: 100, y: 20, width: 400, height: 50 },
    {
      id: "pts-1",
      name: "Точки 1",
      points: [
        { x: 10, y: 10 },
        { x: 200, y: 25 },
      ],
      pointSizes: [8, 20],
      host,
    },
  );
  assert.equal(points.kind, "points");
  assert.equal(points.pointSizes.length, 2);
  assert.equal(points.pointSizes[0], 8);
  assert.equal(points.pointSizes[1], 20);
  assert.equal(points.host?.selector, host.selector);
  doc = addLayer(doc, points);

  doc = updateLayerPointSize(doc, "pts-1", 1, 44);
  assert.equal(findLayer(doc, "pts-1")?.pointSizes[1], 44);
  doc = updateLayerPointSize(doc, "pts-1", 0, 1);
  assert.equal(findLayer(doc, "pts-1")?.pointSizes[0], 2);

  doc = addLayerVertex(doc, "pts-1", 0, { x: 0, y: 0 });
  const inserted = findLayer(doc, "pts-1");
  assert.equal(inserted?.points.length, 3);
  assert.equal(inserted?.pointSizes.length, 3);
  assert.equal(inserted?.pointSizes[1], 2);
  doc = deleteLayerVertex(doc, "pts-1", 1);
  const trimmed = findLayer(doc, "pts-1");
  assert.equal(trimmed?.points.length, 2);
  assert.equal(trimmed?.pointSizes.length, 2);
  assert.equal(trimmed?.pointSizes[0], 2);
  // Converting the layer to a star keeps a size for every generated vertex.
  doc = setStarShape(doc, "pts-1", 20, 0.5);
  const star = findLayer(doc, "pts-1");
  assert.equal(star?.kind, "star");
  assert.equal(star?.points.length, 40);
  assert.equal(star?.pointSizes.length, 40);
  assert.equal(star?.pointSizes[0], DEFAULT_POINT_SIZE);

  // Host-follow scales layer geometry and marker coordinates, keeping sizes editable.
  const followed = syncLayerToHostRect(points, { x: 150, y: 30, width: 200, height: 100 });
  assert.equal(followed.x, 150);
  assert.equal(followed.y, 30);
  assert.equal(followed.width, 200);
  assert.equal(followed.height, 100);
  assert.equal(followed.host?.width, 200);
  assert.equal(followed.host?.height, 100);
  assert.deepEqual(followed.points[0], { x: 5, y: 20 });
  assert.deepEqual(followed.points[1], { x: 100, y: 50 });
  assert.deepEqual(followed.pointSizes, [8, 20]);

  // Host binding and per-point sizes survive sanitisation / project export.
  const restored = sanitizeEditorLayer(JSON.parse(JSON.stringify(points)), 0);
  assert.equal(restored?.host?.label, "Панель");
  assert.deepEqual(restored?.pointSizes, [8, 20]);
  const directPatch = mergeLayerPatch(points, { pointSizes: [5, 30, 14] });
  assert.deepEqual(directPatch?.pointSizes, [5, 30]);
  const patchedHost = mergeLayerPatch(points, { host: null });
  assert.equal(patchedHost?.host, null);
});
