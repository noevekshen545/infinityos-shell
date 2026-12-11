/**
 * Pure transfer decisions shared by paste, drag-and-drop and tests.
 */

export type TransferAction = "copy" | "move";

export const dropDefaultAction = (copyIntent: boolean): TransferAction =>
  copyIntent ? "copy" : "move";

/**
 * De-duplicate a drag payload and drop impossible destinations:
 * the target itself, an item already in the target folder, and a folder's
 * own descendants (which would recurse forever).
 */
export const filterTransferSources = (
  paths: readonly string[],
  target: string,
  parentOf: (path: string) => string,
): string[] => {
  const unique = [...new Set(paths)];
  return unique.filter((path, index) => {
    if (path === target || target.startsWith(`${path}/`) || parentOf(path) === target) {
      return false;
    }
    // Selecting a folder and one of its children moves the folder once.
    return !unique.some(
      (other, otherIndex) => otherIndex !== index && path.startsWith(`${other}/`),
    );
  });
};

export const transferKind = (action: TransferAction): "copy" | "move" => action;
