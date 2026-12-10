/**
 * Win/Meta+Tab is a hold chord: the overview cycles while Meta+Tab is held and
 * the highlighted window opens when Meta is released.  The shell needs to tell
 * the release apart from any other keyup, including the engine's forwarded
 * `domicile-guest-keyup` event from a focused webview.
 */
export const isMetaRelease = (
  event: Pick<KeyboardEvent, "key" | "code">,
): boolean => {
  const key = String(event.key ?? "");
  if (key === "Meta" || key === "OS" || key === "Super" || key === "Super_L" || key === "Super_R") {
    return true;
  }
  return /^(?:Meta|OS|Super)(?:Left|Right)?$/.test(String(event.code ?? ""));
};
