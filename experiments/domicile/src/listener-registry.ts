/**
 * Session-scoped event listener registry.
 *
 * The shell is plain DOM code and many components attach listeners directly to
 * elements. For the inspector's "Events" tab we need to know what is attached
 * and where it came from. `installListenerRegistry()` wraps
 * `EventTarget.prototype.addEventListener` before the shell boots and records
 * the target, event type, function name and a short source snippet.
 *
 * This is diagnostic only: the original listener is always called with the
 * original receiver and arguments. A bounded ring keeps long-lived sessions
 * from growing the registry without limit.
 */

export type ListenerRecord = {
  id: number;
  target: EventTarget;
  type: string;
  /** The function the application passed to addEventListener. */
  listener: EventListenerOrEventListenerObject;
  /** Best-effort function name, or "anonymous". */
  name: string;
  /** First lines of `listener.toString()`, normalised for display. */
  source: string;
  capture: boolean;
  once: boolean;
  passive: boolean | undefined;
  /** Registration order; useful for a stable display order. */
  order: number;
  removed: boolean;
  /** True when this listener was attached through an AbortSignal. */
  signalAborted: boolean;
};

type AddOptions = boolean | AddEventListenerOptions | undefined;

type AddLike = (
  type: string,
  listener: EventListenerOrEventListenerObject | null,
  options?: AddOptions,
) => void;

type RemoveLike = (
  type: string,
  listener: EventListenerOrEventListenerObject | null,
  options?: AddOptions,
) => void;

const MAX_RECORDS = 4000;
/**
 * Detached-target cleanup used to run on every single `addEventListener`,
 * which meant a menu or panel rebuild that registered a few hundred listeners
 * paid a full registry scan for every one of them.  Do it in amortised batches
 * instead; `records` is still hard-capped below, so the registry cannot grow
 * without limit between two passes.
 */
const PRUNE_EVERY = 64;
const records: ListenerRecord[] = [];
let additionsSincePrune = 0;
let installed = false;
let sequence = 0;

const marker = "__infinityDomicileListenerRegistryInstalled";

const normaliseOptions = (
  options: AddOptions,
): { capture: boolean; once: boolean; passive: boolean | undefined } => {
  if (typeof options === "boolean") return { capture: options, once: false, passive: undefined };
  return {
    capture: options?.capture === true,
    once: options?.once === true,
    passive: typeof options?.passive === "boolean" ? options.passive : undefined,
  };
};

const listenerFunction = (
  listener: EventListenerOrEventListenerObject,
): EventListener | null => {
  if (typeof listener === "function") return listener;
  const handle = listener.handleEvent;
  return typeof handle === "function" ? handle : null;
};

const describeSource = (fn: EventListener | null): { name: string; source: string } => {
  if (fn === null) return { name: "listener object", source: "[listener object]" };
  let source = "";
  try {
    source = Function.prototype.toString.call(fn);
  } catch {
    source = "[source unavailable]";
  }
  source = source.replace(/\s+/g, " ").trim().slice(0, 420);
  let name = fn.name.trim();
  if (name === "") {
    const named = /^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(source);
    const assigned = /^(?:async\s*)?\(?[\w$\s,]*\)?\s*=>/.test(source)
      ? ""
      : /^([A-Za-z_$][\w$]*)\s*\(/.exec(source)?.[1] ?? "";
    const method = /^(?:async\s+)?([A-Za-z_$][\w$]*)\s*\(/.exec(source)?.[1] ?? "";
    name = named?.[1] ?? (assigned || method || "anonymous");
  }
  return { name, source };
};

const isNode = (target: EventTarget): target is Node =>
  typeof Node !== "undefined" && target instanceof Node;

/**
 * Drop records whose target has been detached from the document, plus
 * records that were already removed explicitly.  The registry is diagnostic,
 * but its strong `target`/`listener` references otherwise keep closed app
 * windows (and their whole DOM subtree) alive until MAX_RECORDS newer
 * listeners happen to push them out.
 *
 * Compaction is a single in-place pass: the old backwards `splice` loop was
 * O(matches * records) and could stall the shell when a large app window
 * closed.
 */
export const releaseDetached = (): void => {
  let write = 0;
  for (let read = 0; read < records.length; read += 1) {
    const record = records[read];
    if (record === undefined) continue;
    if (record.removed) continue;
    if (isNode(record.target) && !record.target.isConnected) continue;
    records[write] = record;
    write += 1;
  }
  records.length = write;
};

/**
 * Drop records attached to `root` or any of its descendants.  Called when a
 * managed window closes, before its close animation removes the element, so
 * the window DOM is collectable immediately.
 */
export const releaseFor = (root: EventTarget): void => {
  const rootIsNode = isNode(root);
  let write = 0;
  for (let read = 0; read < records.length; read += 1) {
    const record = records[read];
    if (record === undefined) continue;
    const target = record.target;
    const sameRoot = target === root;
    const descendant = rootIsNode && isNode(target) && root.contains(target);
    if (sameRoot || descendant) continue;
    records[write] = record;
    write += 1;
  }
  records.length = write;
};

const prune = (): void => {
  additionsSincePrune += 1;
  // Allow a small batch of slack above the hard cap so a long-lived session
  // does not pay an O(MAX_RECORDS) scan on every single registration once the
  // registry is full.  The array is still bounded by MAX_RECORDS + PRUNE_EVERY.
  if (
    additionsSincePrune < PRUNE_EVERY &&
    records.length <= MAX_RECORDS + PRUNE_EVERY
  ) {
    return;
  }
  additionsSincePrune = 0;
  releaseDetached();
  if (records.length <= MAX_RECORDS + PRUNE_EVERY) return;
  // Keep the newest records; this is a diagnostic view, not an audit log.
  records.splice(0, records.length - MAX_RECORDS);
};

/**
 * Wrap EventTarget.prototype.addEventListener exactly once. Safe to call from
 * both the shell entry point and tests; later calls are no-ops.
 */
export const installListenerRegistry = (): void => {
  if (installed) return;
  if (typeof EventTarget === "undefined") return;
  const scope = globalThis as typeof globalThis & Record<string, unknown>;
  if (scope[marker] === true) {
    installed = true;
    return;
  }
  const prototype = EventTarget.prototype as EventTarget & {
    addEventListener: AddLike;
    removeEventListener: RemoveLike;
  };
  const originalAdd = prototype.addEventListener;
  const originalRemove = prototype.removeEventListener;
  if (typeof originalAdd !== "function" || typeof originalRemove !== "function") return;

  const wrappedAdd: AddLike = function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: AddOptions,
  ): void {
    if (listener !== null && listener !== undefined) {
      const fn = listenerFunction(listener);
      const { name, source } = describeSource(fn);
      const normalised = normaliseOptions(options);
      records.push({
        id: ++sequence,
        target: this,
        type: String(type),
        listener,
        name,
        source,
        capture: normalised.capture,
        once: normalised.once,
        passive: normalised.passive,
        order: sequence,
        removed: false,
        signalAborted: false,
      });
      prune();
    }
    originalAdd.call(this, type, listener, options);
  };

  const wrappedRemove: RemoveLike = function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: AddOptions,
  ): void {
    if (listener !== null && listener !== undefined) {
      const capture = normaliseOptions(options).capture;
      for (let index = records.length - 1; index >= 0; index -= 1) {
        const record = records[index];
        if (record === undefined) continue;
        if (
          record.target === this &&
          record.type === String(type) &&
          record.listener === listener &&
          record.capture === capture &&
          !record.removed
        ) {
          record.removed = true;
          break;
        }
      }
    }
    originalRemove.call(this, type, listener, options);
  };

  try {
    prototype.addEventListener = wrappedAdd;
    prototype.removeEventListener = wrappedRemove;
    scope[marker] = true;
    installed = true;
  } catch {
    // A locked-down embedding can freeze EventTarget; the inspector then shows
    // "registry unavailable" instead of breaking the shell.
  }
};

const liveRecords = (): ListenerRecord[] => records.filter((record) => !record.removed);

/** All listeners registered since installListenerRegistry() ran. */
export const allListeners = (): readonly ListenerRecord[] => liveRecords();

/**
 * Listeners attached to an element and (optionally) its ancestors. This is the
 * view used by the inspector: a click on a label often depends on a listener
 * registered on the card or desktop root.
 */
export const listenersForElement = (
  element: Element,
  includeAncestors = true,
): readonly ListenerRecord[] => {
  const targets = new Set<EventTarget>();
  targets.add(element);
  if (includeAncestors) {
    let parent = element.parentElement;
    while (parent !== null) {
      targets.add(parent);
      parent = parent.parentElement;
    }
    targets.add(document);
    targets.add(window);
  }
  return liveRecords()
    .filter((record) => targets.has(record.target))
    .sort((left, right) => left.order - right.order);
};

/** Registered document/window listeners, useful when an element has none. */
export const globalListeners = (): readonly ListenerRecord[] =>
  liveRecords().filter((record) => record.target === document || record.target === window);

/** Describe an event target for a compact badge in the Events tab. */
export const listenerTargetLabel = (
  element: Element,
  target: EventTarget,
): "element" | "ancestor" | "document" | "window" | "other" => {
  if (target === element) return "element";
  if (target === document) return "document";
  if (target === window) return "window";
  if (target instanceof Element) {
    return element.contains(target) || target.contains(element) ? "ancestor" : "other";
  }
  return "other";
};

/** Clear the registry. The wrapper stays installed. */
export const clearListenerRegistry = (): void => {
  records.length = 0;
  additionsSincePrune = 0;
};
