/**
 * Minimal local React integration for Domicile shells.
 *
 * Mirrors the shape of the upstream `@domicile-desktop/sdk-react` package
 * (`mount`, `DomicileProvider`, `useDomicile`) without requiring an
 * unpublished workspace package. The desktop object comes from the engine and
 * is handed to React through context; React owns the mount root and lifecycle.
 */

import type { ComponentType, ReactNode } from "react";
import {
  Component,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";

type AnyDesktop = Record<string, unknown>;

const DomicileContext = createContext<AnyDesktop | undefined>(undefined);

export const DomicileProvider = ({
  children,
  domicile,
}: {
  children: ReactNode;
  domicile: AnyDesktop;
}) => <DomicileContext value={domicile}>{children}</DomicileContext>;

export const useDomicile = <T = AnyDesktop,>(): T => {
  const desktop = useContext(DomicileContext);
  if (desktop === undefined) {
    throw new Error("useDomicile: the desktop (<DomicileProvider>) was not provided");
  }
  return desktop as T;
};

class FailureBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override componentDidCatch(error: Error): void {
    console.error("infinity-react: shell component failed", error);
  }

  override render(): ReactNode {
    if (this.state.error !== null) {
      return (
        <div className="fatal" role="alert">
          <h1>InfinityOS Shell</h1>
          <p>The React shell failed to render. Reload the shell after fixing the error.</p>
          <pre>{this.state.error.stack ?? this.state.error.message}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

const roots = new WeakMap<HTMLElement, Root>();

/** Mounts a React shell component with the given desktop. */
export const mount =
  (App: ComponentType) =>
  (root: HTMLElement, domicile: unknown): Root => {
    // Own element so the page can append recovery UI beside the React root.
    const element = root.ownerDocument.createElement("div");
    element.className = "infinity-react-root";
    element.style.display = "contents";
    root.append(element);
    const reactRoot = createRoot(element);
    roots.set(root, reactRoot);
    // Synchronous first render: the page must paint nothing before Shell returns.
    flushSync(() => {
      reactRoot.render(
        <FailureBoundary>
          <DomicileProvider domicile={domicile as AnyDesktop}>
            <App />
          </DomicileProvider>
        </FailureBoundary>,
      );
    });
    return reactRoot;
  };

/** Unmount a React root mounted with `mount`. */
export const unmount = (root: HTMLElement): void => {
  const reactRoot = roots.get(root);
  if (reactRoot === undefined) return;
  roots.delete(root);
  reactRoot.unmount();
};

/** Small reusable hook: follow an external store-like source. */
export const useWatch = <T,>(
  source: {
    on: (type: string, listener: () => void) => () => void;
  },
  event: string,
  read: () => T,
): T => {
  const [value, setValue] = useState<T>(() => read());
  useEffect(() => {
    let active = true;
    const refresh = (): void => {
      if (active) setValue(read());
    };
    refresh();
    let off: (() => void) | undefined;
    try {
      off = source.on(event, refresh);
    } catch {
      off = undefined;
    }
    return () => {
      active = false;
      try {
        off?.();
      } catch {
        // Host may have gone away.
      }
    };
  }, [source, event, read]);
  return value;
};

/** Read an element's stable ref helper for consumers that want it. */
export const useHost = <T extends HTMLElement>(): {
  ref: React.RefObject<T | null>;
} => {
  const ref = useRef<T>(null);
  return { ref };
};
