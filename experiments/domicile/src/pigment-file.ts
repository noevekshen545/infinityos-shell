/**
 * Filename and data-URL rules for Pigment's shell save bridge.
 *
 * The editor runs in an iframe and can only post a data URL to the shell.  The
 * shell owns the filesystem, so it must turn an untrusted name/mime pair into a
 * safe path under Pictures/Pigment or Documents/Pigment.
 */

export type PigmentSavePlan = {
  /** Sanitised file name including an extension. */
  name: string;
  /** Home-relative directory, always one of the two Pigment folders. */
  folder: "Documents/Pigment" | "Pictures/Pigment";
  /** Project JSON goes to Documents; rendered images go to Pictures. */
  json: boolean;
  /** MIME type to echo back to the editor when the caller sent none. */
  mime: string;
};

const extensionForMime = (mime: string): string => {
  const value = mime.toLowerCase().split(";")[0]?.trim() ?? "";
  switch (value) {
    case "image/png":
      return "png";
    case "image/jpeg":
    case "image/jpg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/svg+xml":
      return "svg";
    case "application/json":
      return "json";
    case "application/pdf":
      return "pdf";
    case "text/plain":
      return "txt";
    default:
      return "";
  }
};

const mimeForExtension = (extension: string): string => {
  switch (extension) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "svg":
      return "image/svg+xml";
    case "json":
      return "application/json";
    case "pdf":
      return "application/pdf";
    case "txt":
      return "text/plain";
    default:
      return "application/octet-stream";
  }
};

const knownExtensions = new Set([
  "png", "jpg", "jpeg", "webp", "gif", "svg", "json", "pdf", "txt",
]);

/**
 * Turn a posted project/image name into a flat file name inside a fixed folder.
 * Path separators, control characters and reserved punctuation are removed, so
 * a name such as `../../.ssh/authorized_keys` becomes `authorized_keys.png` in
 * `~/Pictures/Pigment`, never a path outside it.
 */
export const planPigmentSave = (name: string, mime: string): PigmentSavePlan => {
  const base = (String(name || "").split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f:*?"<>|]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/\.+$/, "")
    .trim();

  const extensionMatch = /\.([a-z0-9]{1,8})$/i.exec(base);
  let extension = (extensionMatch?.[1] ?? "").toLowerCase();
  let stem = extension === "" ? base : base.slice(0, -(extension.length + 1));
  if (!knownExtensions.has(extension)) {
    // An unknown suffix is part of the visible name, not a file type.  The
    // MIME type decides the extension instead.
    stem = base;
    extension = "";
  }

  const mimeExtension = extensionForMime(String(mime || ""));
  const json = mimeExtension === "json" || extension === "json";
  if (json) {
    extension = "json";
  } else if (extension === "") {
    extension = mimeExtension || "png";
  }

  stem = stem.replace(/^\.+/, "").replace(/\.+$/, "").trim();
  if (stem === "") stem = "pigment";
  const maxStem = Math.max(1, 96 - extension.length - 1);
  const safeName = `${stem.slice(0, maxStem)}.${extension}`;
  return {
    name: safeName,
    folder: json ? "Documents/Pigment" : "Pictures/Pigment",
    json,
    mime: json ? "application/json" : mimeForExtension(extension),
  };
};

/** Decode the `data:` URL the editor posts into raw bytes. */
export const dataUrlBytes = (dataUrl: string): Uint8Array => {
  const match = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(String(dataUrl || ""));
  if (match === null) throw new Error("invalid data URL");
  const isBase64 = match[2] === ";base64";
  const body = match[3] ?? "";
  if (!isBase64) return new TextEncoder().encode(decodeURIComponent(body));
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
};

/**
 * Read a `Result` coming through the loosely-typed `DomicileLike.files`
 * surface.  Older engine builds return bare values, so anything without an
 * `isOk` method is treated as a success.
 */
export const unwrapFileResult = (
  result: unknown,
): { ok: boolean; error: string; value: unknown } => {
  const candidate = result as {
    isOk?: () => boolean;
    match?: (matchers: {
      Ok: (value: unknown) => unknown;
      Err: (error: unknown) => unknown;
    }) => unknown;
    unwrap?: () => unknown;
  } | null | undefined;
  if (candidate === null || candidate === undefined || typeof candidate.isOk !== "function") {
    return { ok: true, error: "", value: result };
  }
  try {
    if (candidate.isOk()) {
      return { ok: true, error: "", value: candidate.unwrap?.() };
    }
    const failure = candidate.match?.({
      Ok: (value) => value,
      Err: (error) => error,
    });
    const message =
      failure !== null && typeof failure === "object" && "message" in failure &&
      typeof failure.message === "string"
        ? failure.message
        : "";
    return { ok: false, error: message, value: undefined };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      value: undefined,
    };
  }
};
