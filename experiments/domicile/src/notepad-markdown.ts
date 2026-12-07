/**
 * Small, safe Markdown renderer for the InfinityOS notepad.
 *
 * The notepad is a local editor, so the renderer must never turn note text
 * into executable HTML: every text run is escaped before it reaches the
 * preview, links are limited to http(s) and mailto URLs, and only the fixed
 * tags below can ever be emitted.  Inline parsing works on the raw source and
 * escapes each text token exactly once; no generated markup is ever fed back
 * through the formatter or inserted inside an attribute.
 */

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  bsol: "\\",
  colon: ":",
  gt: ">",
  lt: "<",
  newline: "\n",
  nbsp: "\u00a0",
  quot: '"',
  sol: "/",
  tab: "\t",
};

const decodeEntitiesOnce = (value: string): string =>
  value.replace(
    /&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,31});/gi,
    (match, body: string) => {
      if (body.startsWith("#")) {
        const hex = body[1] === "x" || body[1] === "X";
        const codePoint = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
        if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) {
          return match;
        }
        try {
          return String.fromCodePoint(codePoint);
        } catch {
          return match;
        }
      }
      return NAMED_ENTITIES[body.toLowerCase()] ?? match;
    },
  );

/**
 * Decode entities repeatedly before validating a URL, so `javascript&#58;`
 * and double-encoded variants cannot hide a scheme.  The decoded value is
 * escaped again when it is written to the href attribute.
 */
const decodeEntities = (value: string): string => {
  let current = value;
  for (let pass = 0; pass < 4; pass += 1) {
    const next = decodeEntitiesOnce(current);
    if (next === current) break;
    current = next;
  }
  return current;
};

const SAFE_PROTOCOLS: ReadonlySet<string> = new Set(["http", "https", "mailto"]);

const safeUrl = (value: string): string | null => {
  const decoded = decodeEntities(value).trim();
  if (decoded === "") return null;
  // Whitespace and control characters are stripped by URL parsers; reject
  // them outright so an encoded scheme cannot be reconstructed later.  Quotes
  // and tag delimiters must be percent-encoded, which keeps the href value
  // incapable of ever containing markup-looking text.
  if (/[\u0000-\u0020\u007f-\u009f<>"'`]/.test(decoded)) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(decoded)?.[1]?.toLowerCase();
  return scheme !== undefined && SAFE_PROTOCOLS.has(scheme) ? decoded : null;
};

const MAX_INLINE_DEPTH = 8;
const MAX_BLOCKQUOTE_DEPTH = 16;

const findDelimiter = (input: string, from: number, delimiter: string): number => {
  let index = from;
  while (index < input.length) {
    if (input[index] === "\\") {
      index += 2;
      continue;
    }
    if (input.startsWith(delimiter, index)) return index;
    index += 1;
  }
  return -1;
};

/** Closing parenthesis for a link target, allowing balanced pairs in URLs. */
const findLinkEnd = (input: string, from: number): number => {
  let depth = 0;
  let inCode = false;
  for (let index = from; index < input.length; index += 1) {
    const character = input[index] ?? "";
    if (character === "\\") {
      index += 1;
      continue;
    }
    if (character === "`") {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    if (character === "(") depth += 1;
    else if (character === ")") {
      if (depth === 0) return index;
      depth -= 1;
    }
  }
  return -1;
};

const findSingleDelimiter = (input: string, from: number, delimiter: string): number => {
  let index = from;
  while (index < input.length) {
    if (input[index] === "\\") {
      index += 2;
      continue;
    }
    if (
      input[index] === delimiter &&
      input[index - 1] !== delimiter &&
      input[index + 1] !== delimiter
    ) {
      return index;
    }
    index += 1;
  }
  return -1;
};

const renderInline = (input: string, allowLinks = true, depth = 0): string => {
  if (depth > MAX_INLINE_DEPTH) return escapeHtml(input);
  const specials = allowLinks ? "\\`[*_~" : "\\`*_~";
  let output = "";
  let index = 0;
  while (index < input.length) {
    const character = input[index] ?? "";

    if (character === "\\" && index + 1 < input.length) {
      output += escapeHtml(input[index + 1] ?? "");
      index += 2;
      continue;
    }

    if (character === "`") {
      const close = input.indexOf("`", index + 1);
      if (close > index + 1) {
        output += `<code>${escapeHtml(input.slice(index + 1, close))}</code>`;
        index = close + 1;
        continue;
      }
    }

    if (allowLinks && character === "[") {
      const labelEnd = input.indexOf("](", index + 1);
      if (labelEnd > index + 1) {
        const urlStart = labelEnd + 2;
        const urlEnd = findLinkEnd(input, urlStart);
        if (urlEnd > urlStart) {
          const label = renderInline(input.slice(index + 1, labelEnd), false, depth + 1);
          const href = safeUrl(input.slice(urlStart, urlEnd));
          output +=
            href === null
              ? label
              : `<a href="${escapeHtml(href)}" rel="noreferrer">${label}</a>`;
          index = urlEnd + 1;
          continue;
        }
      }
    }

    if (character === "~" && input.startsWith("~~", index)) {
      const close = findDelimiter(input, index + 2, "~~");
      if (close > index + 2) {
        output += `<del>${renderInline(input.slice(index + 2, close), allowLinks, depth + 1)}</del>`;
        index = close + 2;
        continue;
      }
    }

    if (character === "*" || character === "_") {
      let runLength = 1;
      while (input[index + runLength] === character) runLength += 1;
      const delimiter =
        runLength >= 3
          ? character.repeat(3)
          : runLength === 2
            ? character + character
            : character;
      const contentStart = index + delimiter.length;
      const close =
        delimiter.length >= 2
          ? findDelimiter(input, contentStart, delimiter)
          : findSingleDelimiter(input, contentStart, delimiter);
      if (close > contentStart) {
        const body = renderInline(input.slice(contentStart, close), allowLinks, depth + 1);
        if (delimiter.length === 3) {
          output += `<strong><em>${body}</em></strong>`;
        } else {
          const tag = delimiter.length === 2 ? "strong" : "em";
          output += `<${tag}>${body}</${tag}>`;
        }
        index = close + delimiter.length;
        continue;
      }
    }

    let end = index + 1;
    while (end < input.length && !specials.includes(input[end] ?? "")) end += 1;
    output += escapeHtml(input.slice(index, end));
    index = end;
  }
  return output;
};

const tableCells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());

const tableSeparator = (line: string): boolean =>
  /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line);

const isBlockStart = (line: string): boolean =>
  /^\s*```/.test(line) ||
  /^\s*#{1,6}\s+/.test(line) ||
  /^\s*>\s?/.test(line) ||
  /^\s*([-*+]|\d+\.)\s+/.test(line) ||
  /^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line);

const renderBlocks = (source: string, depth: number): string => {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const output: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim() === "") {
      index += 1;
      continue;
    }

    const fence = line.match(/^\s*```\s*([\w-]*)\s*$/);
    if (fence !== null) {
      const language = fence[1] ?? "";
      index += 1;
      const code: string[] = [];
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index] ?? "")) {
        code.push(lines[index] ?? "");
        index += 1;
      }
      if (index < lines.length) index += 1;
      const languageClass = language === "" ? "" : ` class="language-${escapeHtml(language)}"`;
      output.push(`<pre><code${languageClass}>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }

    const heading = line.match(/^\s*(#{1,6})\s+(.*)$/);
    if (heading !== null) {
      const level = heading[1]?.length ?? 1;
      output.push(`<h${level}>${renderInline(heading[2] ?? "")}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      output.push("<hr>");
      index += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index] ?? "")) {
        quote.push((lines[index] ?? "").replace(/^\s*>\s?/, ""));
        index += 1;
      }
      const body =
        depth >= MAX_BLOCKQUOTE_DEPTH
          ? `<p>${quote.map((part) => renderInline(part)).join("<br>")}</p>`
          : renderBlocks(quote.join("\n"), depth + 1);
      output.push(`<blockquote>${body}</blockquote>`);
      continue;
    }

    const listMatch = line.match(/^\s*([-*+]|\d+\.)\s+/);
    if (listMatch !== null) {
      const ordered = /^\d+\.$/.test(listMatch[1] ?? "");
      const items: string[] = [];
      while (index < lines.length) {
        const item = (lines[index] ?? "").match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
        if (item === null || /^\d+\.$/.test(item[1] ?? "") !== ordered) break;
        let body = item[2] ?? "";
        const task = body.match(/^\[([ xX])\]\s+(.*)$/);
        if (task !== null) {
          const checked = (task[1] ?? "").toLowerCase() === "x";
          body = `<span class="np-task">${checked ? "☑" : "☐"}</span> ${renderInline(task[2] ?? "")}`;
        } else {
          body = renderInline(body);
        }
        items.push(`<li>${body}</li>`);
        index += 1;
      }
      output.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
      continue;
    }

    if (
      index + 1 < lines.length &&
      line.includes("|") &&
      tableSeparator(lines[index + 1] ?? "")
    ) {
      const header = tableCells(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && (lines[index] ?? "").includes("|")) {
        rows.push(tableCells(lines[index] ?? ""));
        index += 1;
      }
      const head = header.map((cell) => `<th>${renderInline(cell)}</th>`).join("");
      const body = rows
        .map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell)}</td>`).join("")}</tr>`)
        .join("");
      output.push(`<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`);
      continue;
    }

    const paragraph: string[] = [line];
    index += 1;
    while (index < lines.length) {
      const next = lines[index] ?? "";
      if (next.trim() === "" || isBlockStart(next)) break;
      paragraph.push(next);
      index += 1;
    }
    output.push(`<p>${paragraph.map((part) => renderInline(part)).join("<br>")}</p>`);
  }

  return output.join("\n");
};

export const renderMarkdown = (source: string): string => renderBlocks(source, 0);
