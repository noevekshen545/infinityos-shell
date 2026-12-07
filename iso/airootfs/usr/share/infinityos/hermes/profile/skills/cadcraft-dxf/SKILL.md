---
name: cadcraft-dxf
description: "Create CADCraft drawings: generate and verify DXF files."
---

# CADCraft drawings via generated DXF

CADCraft (Infinity default app at app/defaultapps/cadcraft-web-*) is a 2D CAD — an AutoCAD clone in Rust/WASM. It has NO 3D solids and NO way to load a file by URL parameter or from the agent side. The only channel is a DXF file the user opens in the app (File → Open or drag-drop), so "make X in CADCraft" = generate a valid DXF and hand the user its path.

## Procedure

1. Interpret the model in 2D terms. A 3D request (cube, box, bracket) becomes an isometric wireframe or a multi-view drawing. Isometric projection of a point (x,y,z): px = (x−y)·cos30, py = (x+y)·sin30 + z. Use a round edge size (100).
2. Write an ASCII DXF, R12 flavor ($ACADVER AC1009) — maximum parser compatibility. Structure: minimal HEADER, TABLES with LTYPE (define CONTINUOUS and DASHED) and LAYER entries, then ENTITIES with LINEs carrying group code 8 for layer. Separate visible edges (solid, bright color) from hidden edges (DASHED linetype, grey) on distinct layers — that is what a real drafting sheet looks like.
3. Verify the file by parsing it back before delivering: a node -e script reading group-code pairs, counting entities per layer, and checking vertex degrees. An isometric cube must come out as exactly 12 LINEs with degrees [3,3,3,3,3,3,6] — the 6 is the projected center where front and back corners coincide; do not "fix" that as an error.
4. Save to the user's real desktop (C:\Users\infinity\Desktop, NOT the Hermes home dir) and give the plain path. Tell the user: open in CADCraft via File → Open, then ZOOM → Extents to fit the view.

## Pitfalls

- Do not offer 3D primitives or claim CADCraft can rotate a solid — it is planar drafting only; say so and deliver the projection instead.
- Group codes in R12 DXF are right-aligned in a 3-space field ("  8", " 10"); parsers pair lines strictly (code, value), so keep one pair per two lines and end with 0/EOF.
- A DASHED linetype used by a layer must be defined in the LTYPE table first, or the hidden lines render solid.

## Resources

- templates/cube-iso.dxf — verified isometric-cube R12 DXF (12 edges, visible/hidden layers); copy and adapt coordinates for other boxes.
