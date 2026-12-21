/**
 * Small local React integration for Domicile.
 *
 * Mirrors the parts of `@domicile-desktop/sdk-react` the clean shell needs
 * (provider/context and guarded event subscriptions) without depending on an
 * unpublished package or newer SDK types than the 3.0.0 package in this
 * experiment.
 */

import type { Domicile } from "@domicile-desktop/sdk/shell";
import type { ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";

const DomicileContext = createContext<Domicile | undefined>(undefined);

export const DomicileProvider = ({
  children,
  domicile,
}: {
  children: ReactNode;
  domicile: Domicile;
}) => <DomicileContext value={domicile}>{children}</DomicileContext>;

export const useDomicile = (): Domicile => {
  const domicile = useContext(DomicileContext);
  if (domicile === undefined) {
    throw new Error("useDomicile: the desktop (<DomicileProvider>) was not provided");
  }
  return domicile;
};

export type Watchable<K extends string> = {
  // Domicile's `On<Listeners>` is generic over the event map; `any` keeps this
  // structural type assignable to each namespace's typed `on`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on?: (type: K, listener: (...args: any[]) => void) => unknown;
};

const subscribeGuarded = <K extends string>(
  source: Watchable<K> | undefined,
  type: K,
  onChange: () => void,
): (() => void) => {
  if (source === undefined || typeof source.on !== "function") return () => {};
  try {
    const off = source.on(type, onChange);
    return typeof off === "function" ? (off as () => void) : () => {};
  } catch {
    return () => {};
  }
};

/**
 * Call `handler` on each `type` event of `source`, tolerating hosts that omit
 * the namespace, throw from `on`, or return no unsubscribe function.
 */
export const useDomicileEvent = <K extends string>(
  source: Watchable<K> | undefined,
  type: K,
  handler: (arg?: unknown) => void,
): void => {
  const saved = useRef(handler);
  saved.current = handler;
  useEffect(() => {
    if (source === undefined || typeof source.on !== "function") return undefined;
    let off: unknown;
    try {
      off = source.on(type, (arg?: unknown) => saved.current(arg));
    } catch {
      return undefined;
    }
    return () => {
      if (typeof off === "function") {
        try {
          (off as () => void)();
        } catch {
          // Ignore listener teardown failures.
        }
      }
    };
  }, [source, type]);
};

/**
 * Read a value from a Domicile namespace and re-read it on `type` events.
 * `read` must return the same value (or a stable reference) until the event.
 */
export const useWatch = <K extends string, T>(
  source: Watchable<K> | undefined,
  type: K,
  read: () => T,
  fallback: T,
): T => {
  const readRef = useRef(read);
  readRef.current = read;
  const subscribe = useCallback(
    (onChange: () => void) => subscribeGuarded(source, type, onChange),
    [source, type],
  );
  const getSnapshot = useCallback((): T => {
    try {
      return readRef.current();
    } catch {
      return fallback;
    }
  }, [fallback]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
};
