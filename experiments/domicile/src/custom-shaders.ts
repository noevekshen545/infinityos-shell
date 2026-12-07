/**
 * User-authored SkSL shader effects.
 *
 * The settings UI stores custom programs in localStorage and passes them to
 * the engine through `customShaderToEffect`. Effects are registered as
 * `custom-<slug>` so they cannot collide with the built-in Domicile effects.
 */

export const CUSTOM_SHADER_STORAGE = "infinityos.domicile.shaders.v1";
export const CUSTOM_SHADER_PREFIX = "custom-";
export const MAX_CUSTOM_SHADERS = 32;
export const MAX_SHADER_CHARS = 20_000;

export type CustomShaderMesh =
  | { kind: "none" }
  | { kind: "grid"; columns: number; rows: number }
  | { kind: "instances"; count: number };

export type CustomShader = {
  id: string;
  name: string;
  fragment: string;
  vertex: string;
  mesh: CustomShaderMesh;
  outset: "none" | "screen";
  createdAt: number;
  updatedAt: number;
};

export type CustomShaderInput = {
  name: string;
  fragment: string;
  vertex: string;
  mesh: CustomShaderMesh;
  outset: "none" | "screen";
};

export type CustomShaderResult =
  | { ok: true; value: CustomShader }
  | { ok: false; error: string };

const ID_PATTERN = /^custom-[a-z0-9][a-z0-9-]{0,39}$/;
const NAME_LIMIT = 60;
const SLUG_LIMIT = 40;

const failure = (error: string): CustomShaderResult => ({ ok: false, error });

/** Whether `name` can be the id of a custom shader. */
export const isCustomShaderName = (name: string): boolean => ID_PATTERN.test(name);

/** A lowercase ASCII slug, capped so a numbered suffix still fits the id. */
const slugFor = (name: string): string => {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_LIMIT)
    .replace(/-+$/g, "");
  return slug === "" ? "shader" : slug;
};

const uniqueId = (slug: string, existing: readonly CustomShader[]): string => {
  const used = new Set(existing.map((shader) => shader.id));
  const first = `${CUSTOM_SHADER_PREFIX}${slug}`;
  if (!used.has(first)) return first;
  for (let index = 2; ; index += 1) {
    const suffix = `-${index.toString()}`;
    const base =
      slug.slice(0, Math.max(1, SLUG_LIMIT - suffix.length)).replace(/-+$/g, "") ||
      "shader";
    const candidate = `${CUSTOM_SHADER_PREFIX}${base}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
};

const readMesh = (value: unknown): CustomShaderMesh | undefined => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const mesh = value as Record<string, unknown>;
  if (mesh.kind === "none") return { kind: "none" };
  if (mesh.kind === "grid") {
    const columns = mesh.columns;
    const rows = mesh.rows;
    if (
      typeof columns !== "number" ||
      typeof rows !== "number" ||
      !Number.isInteger(columns) ||
      !Number.isInteger(rows) ||
      columns < 1 ||
      columns > 128 ||
      rows < 1 ||
      rows > 128 ||
      columns * rows > 16_384
    ) {
      return undefined;
    }
    return { kind: "grid", columns, rows };
  }
  if (mesh.kind === "instances") {
    const count = mesh.count;
    if (
      typeof count !== "number" ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 16_384
    ) {
      return undefined;
    }
    return { kind: "instances", count };
  }
  return undefined;
};

const readFragment = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const fragment = value.trim();
  if (
    fragment === "" ||
    fragment.length > MAX_SHADER_CHARS ||
    !fragment.includes("main(")
  ) {
    return undefined;
  }
  return fragment;
};

const readVertex = (value: unknown): string | undefined => {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return undefined;
  const vertex = value.trim();
  if (vertex.length > MAX_SHADER_CHARS) return undefined;
  if (vertex !== "" && !vertex.includes("main(")) return undefined;
  return vertex;
};

const readName = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const name = value.trim();
  if (name.length < 1 || name.length > NAME_LIMIT) return undefined;
  return name;
};

const readStoredShader = (value: unknown): CustomShader | undefined => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || !isCustomShaderName(row.id)) {
    return undefined;
  }
  const name = readName(row.name);
  const fragment = readFragment(row.fragment);
  const vertex = readVertex(row.vertex);
  const mesh = readMesh(row.mesh);
  if (name === undefined || fragment === undefined || vertex === undefined) {
    return undefined;
  }
  if (mesh === undefined) {
    return undefined;
  }
  if (vertex !== "" && mesh.kind === "none") return undefined;
  if (vertex === "" && mesh.kind !== "none") return undefined;
  if (row.outset !== "none" && row.outset !== "screen") return undefined;
  return {
    id: row.id,
    name,
    fragment,
    vertex,
    mesh,
    outset: row.outset,
    createdAt:
      typeof row.createdAt === "number" && Number.isFinite(row.createdAt)
        ? row.createdAt
        : 0,
    updatedAt:
      typeof row.updatedAt === "number" && Number.isFinite(row.updatedAt)
        ? row.updatedAt
        : 0,
  };
};

/** Reads the stored shaders, ignoring corrupt or incomplete entries. */
export function loadCustomShaders(): CustomShader[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(CUSTOM_SHADER_STORAGE);
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const shaders: CustomShader[] = [];
    for (const entry of parsed) {
      if (shaders.length >= MAX_CUSTOM_SHADERS) break;
      const shader = readStoredShader(entry);
      if (shader !== undefined) shaders.push(shader);
    }
    return shaders;
  } catch {
    return [];
  }
}

/** Writes the shader list; storage failures only lose the change. */
export function saveCustomShaders(shaders: readonly CustomShader[]): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(CUSTOM_SHADER_STORAGE, JSON.stringify(shaders));
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates `input` and produces a shader. When `editId` is supplied its id
 * is kept; otherwise a slug id is generated and numbered on collision.
 */
export function createCustomShader(
  input: CustomShaderInput,
  existing: readonly CustomShader[],
  editId?: string,
): CustomShaderResult {
  const name = readName(input.name);
  if (name === undefined) {
    return failure(`Name must be 1-${NAME_LIMIT.toString()} characters`);
  }

  const fragment = readFragment(input.fragment);
  if (fragment === undefined) {
    return failure(
      `Fragment must contain main( and be at most ${MAX_SHADER_CHARS.toString()} characters`,
    );
  }

  const vertex = readVertex(input.vertex);
  if (vertex === undefined) {
    return failure(
      `Vertex must contain main( and be at most ${MAX_SHADER_CHARS.toString()} characters`,
    );
  }

  const mesh = readMesh(input.mesh);
  if (mesh === undefined) {
    return failure("Mesh grid must be 1-128 by 1-128 (at most 16384 cells) or 1-16384 instances");
  }
  if (vertex !== "" && mesh.kind === "none") {
    return failure("A vertex program requires a mesh");
  }
  if (vertex === "" && mesh.kind !== "none") {
    return failure("A mesh requires a vertex program");
  }

  if (input.outset !== "none" && input.outset !== "screen") {
    return failure('Outset must be "none" or "screen"');
  }

  if (editId !== undefined && !isCustomShaderName(editId)) {
    return failure("Invalid custom shader id");
  }

  const previous =
    editId === undefined
      ? undefined
      : existing.find((shader) => shader.id === editId);
  if (previous === undefined && existing.length >= MAX_CUSTOM_SHADERS) {
    return failure(`At most ${MAX_CUSTOM_SHADERS.toString()} custom shaders`);
  }

  const now = Date.now();
  return {
    ok: true,
    value: {
      id: editId ?? uniqueId(slugFor(name), existing),
      name,
      fragment,
      vertex,
      mesh,
      outset: input.outset,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    },
  };
}

/** Removes `id` from storage and returns the remaining shaders. */
export function deleteCustomShader(id: string): CustomShader[] {
  const remaining = loadCustomShaders().filter((shader) => shader.id !== id);
  saveCustomShaders(remaining);
  return remaining;
}

/** Converts a stored shader into the shape the engine registers. */
export function customShaderToEffect(shader: CustomShader): {
  sksl: string;
  vertex?: string;
  mesh?: { grid: [number, number] } | { instances: number };
  outset?: 0 | "screen";
} {
  const effect: {
    sksl: string;
    vertex?: string;
    mesh?: { grid: [number, number] } | { instances: number };
    outset?: 0 | "screen";
  } = {
    sksl: shader.fragment,
    outset: shader.outset === "screen" ? "screen" : 0,
  };
  if (shader.vertex !== "") effect.vertex = shader.vertex;
  if (shader.mesh.kind === "grid") {
    effect.mesh = { grid: [shader.mesh.columns, shader.mesh.rows] };
  } else if (shader.mesh.kind === "instances") {
    effect.mesh = { instances: shader.mesh.count };
  }
  return effect;
}

/** Tells the shell that its shader list changed. */
export function notifyCustomShadersChanged(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent("infinityos-shaders-change"));
  } catch {
    // A closing window or a host without CustomEvent simply skips the event.
  }
}
