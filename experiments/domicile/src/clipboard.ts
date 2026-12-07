/**
 * Copy text without letting a denied clipboard permission become an
 * unhandled rejection.  The shell supervisor treats an unhandled rejection as
 * a crashed shell and reloads the whole desktop, which is far too heavy for a
 * failed "Copy path" action.
 *
 * The Clipboard API is the normal path; the hidden textarea fallback keeps
 * copy working in engines that expose the API but deny write permission.
 */
const legacyCopy = (text: string): boolean => {
  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.left = "-9999px";
  area.style.top = "0";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
};

export const copyText = async (text: string): Promise<boolean> => {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard !== undefined) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied, document not focused, or no secure context.  Try the
    // old selection-based path rather than rejecting into the supervisor.
  }
  return legacyCopy(text);
};
