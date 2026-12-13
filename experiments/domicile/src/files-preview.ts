/**
 * Preview capability detection and command builders for the Files app.
 *
 * Everything here is optional: a missing ffmpeg, LibreOffice, ImageMagick or
 * dcraw/ufraw simply leaves the existing icon and a short explanation.  No
 * package is assumed and no preview command runs through a shell.
 */

export type PreviewKind =
  | "image"
  | "video"
  | "pdf"
  | "text"
  | "office"
  | "raw"
  | "archive"
  | "none";

export type PreviewTools = {
  ffmpeg: boolean;
  libreoffice: boolean;
  soffice: boolean;
  magick: boolean;
  convert: boolean;
  dcraw: boolean;
  dcraw_emu: boolean;
  ufraw: boolean;
  pdftoppm: boolean;
};

export type PreviewCommand = {
  tool: string;
  argv: string[];
  cwd?: string;
  /** Empty when the command writes its image to stdout. */
  output?: string;
  mime: string;
};

export const EMPTY_PREVIEW_TOOLS: PreviewTools = {
  ffmpeg: false,
  libreoffice: false,
  soffice: false,
  magick: false,
  convert: false,
  dcraw: false,
  dcraw_emu: false,
  ufraw: false,
  pdftoppm: false,
};

/** Videos above this size are previewed as a still to avoid a huge blob read. */
export const VIDEO_STREAM_LIMIT = 160 * 1024 * 1024;

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico|avif)$/i;
const VIDEO = /\.(mp4|m4v|webm|ogv|ogg|mov|mkv|avi|wmv|flv)$/i;
const PDF = /\.pdf$/i;
const TEXT =
  /\.(txt|md|markdown|json|js|mjs|cjs|ts|tsx|jsx|css|html|htm|xml|yml|yaml|toml|ini|conf|sh|zsh|bash|fish|py|lua|rs|c|h|cpp|hpp|log|csv|tsv|svg|srt|vtt)$/i;
const OFFICE =
  /\.(doc|docx|odt|rtf|xls|xlsx|ods|ppt|pptx|odp|pages|numbers|key|vsdx|epub)$/i;
const RAW =
  /\.(cr2|cr3|nef|arw|dng|orf|raf|rw2|pef|srw|raw|3fr|erf|k25|kdc|mrw|nrw|x3f|srf|sr2)$/i;
const ARCHIVE = /\.(zip|7z|rar|tar|tar\.gz|tgz|tar\.xz|txz|tar\.zst|tzst|tar\.bz2|tbz2)$/i;

export const isVideoName = (name: string): boolean => VIDEO.test(name);
export const isImagePreviewName = (name: string): boolean => IMAGE.test(name);
export const isPdfPreviewName = (name: string): boolean => PDF.test(name);
export const isTextPreviewName = (name: string): boolean => TEXT.test(name);
export const isOfficeName = (name: string): boolean => OFFICE.test(name);
export const isRawName = (name: string): boolean => RAW.test(name);
export const isArchivePreviewName = (name: string): boolean => ARCHIVE.test(name);

export const previewKind = (name: string): PreviewKind => {
  if (isImagePreviewName(name)) return "image";
  if (isVideoName(name)) return "video";
  if (isPdfPreviewName(name)) return "pdf";
  if (isOfficeName(name)) return "office";
  if (isRawName(name)) return "raw";
  if (isTextPreviewName(name)) return "text";
  if (isArchivePreviewName(name)) return "archive";
  return "none";
};

export const videoMime = (name: string): string => {
  const lower = name.toLowerCase();
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".ogv") || lower.endsWith(".ogg")) return "video/ogg";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".mkv")) return "video/x-matroska";
  if (lower.endsWith(".avi")) return "video/x-msvideo";
  if (lower.endsWith(".wmv")) return "video/x-ms-wmv";
  if (lower.endsWith(".flv")) return "video/x-flv";
  return "video/mp4";
};

const fileUri = (path: string): string =>
  `file://${path
    .split("/")
    .map((segment, index) => (index === 0 ? "" : encodeURIComponent(segment)))
    .join("/")}`;

export const ffmpegThumbnailArgv = (
  path: string,
  target: string,
  seconds = 1,
): string[] => [
  "timeout",
  "45",
  "ffmpeg",
  "-v",
  "error",
  "-ss",
  String(seconds),
  "-i",
  path,
  "-frames:v",
  "1",
  "-vf",
  "scale=1280:-2:force_original_aspect_ratio=decrease",
  "-y",
  target,
];

export const officeCommand = (
  tools: Pick<PreviewTools, "libreoffice" | "soffice">,
): "libreoffice" | "soffice" | null =>
  tools.libreoffice ? "libreoffice" : tools.soffice ? "soffice" : null;

export const officeConvertArgv = (
  command: "libreoffice" | "soffice",
  path: string,
  outDir: string,
  profileDir: string,
): string[] => [
  "timeout",
  "90",
  command,
  "--headless",
  "--norestore",
  "--invisible",
  `-env:UserInstallation=${fileUri(profileDir)}`,
  "--convert-to",
  "pdf",
  "--outdir",
  outDir,
  path,
];

const splitName = (name: string): { stem: string; extension: string } => {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return { stem: name, extension: "" };
  return { stem: name.slice(0, dot), extension: name.slice(dot) };
};

export const officePreviewPath = (path: string, outDir: string): string => {
  const name = path.replace(/\/+$/, "").split("/").pop() ?? path;
  return `${outDir.replace(/\/+$/, "")}/${splitName(name).stem}.pdf`;
};

/**
 * RAW candidates in preference order. ImageMagick and ufraw write a JPEG;
 * dcraw/dcraw_emu extract the embedded thumbnail to stdout (`-e -c`).
 */
export const rawPreviewCandidates = (
  path: string,
  targetJpeg: string,
  tools: PreviewTools,
): PreviewCommand[] => {
  const candidates: PreviewCommand[] = [];
  if (tools.magick) {
    candidates.push({
      tool: "magick",
      argv: ["timeout", "45", "magick", `${path}[0]`, "-auto-orient", "-thumbnail", "1400x1400", targetJpeg],
      output: targetJpeg,
      mime: "image/jpeg",
    });
  }
  if (tools.convert) {
    candidates.push({
      tool: "convert",
      argv: ["timeout", "45", "convert", `${path}[0]`, "-auto-orient", "-thumbnail", "1400x1400", targetJpeg],
      output: targetJpeg,
      mime: "image/jpeg",
    });
  }
  if (tools.ufraw) {
    candidates.push({
      tool: "ufraw-batch",
      argv: ["timeout", "45", "ufraw-batch", "--overwrite", "--out-type=jpeg", "--output", targetJpeg, path],
      output: targetJpeg,
      mime: "image/jpeg",
    });
  }
  if (tools.dcraw) {
    candidates.push({
      tool: "dcraw",
      argv: ["timeout", "45", "dcraw", "-e", "-c", path],
      mime: "image/jpeg",
    });
  }
  if (tools.dcraw_emu) {
    candidates.push({
      tool: "dcraw_emu",
      argv: ["timeout", "45", "dcraw_emu", "-e", "-c", path],
      mime: "image/jpeg",
    });
  }
  return candidates;
};
