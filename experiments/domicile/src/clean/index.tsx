/**
 * InfinityOS Clean Shell v2 — React 19 entry.
 *
 * A deliberately small, self-contained shell for isolating native cursor
 * behaviour. It does not import the v1 shell, the design packs, the inspector,
 * the extension system, Companion, or any of the backend API clients.
 *
 * Cursor policy: this shell never assigns a root cursor, never uses custom
 * cursor images and never hides the native cursor. Interactive surfaces only
 * use ordinary CSS cursor keywords so Domicile can drive the native XCursor
 * theme.
 */

import "./clean.css";

import type { Domicile } from "@domicile-desktop/sdk/shell";
import type { ErrorInfo, ReactNode } from "react";
import { Component } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { DomicileProvider } from "./domicile-react";
import { CleanShellApp } from "./ShellApp";

class FailureBoundary extends Component<
  { children: ReactNode },
  { error: unknown }
> {
  override state: { error: unknown } = { error: undefined };

  static getDerivedStateFromError(error: unknown): { error: unknown } {
    return { error };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error("infinityos-clean: shell failed to start", error, info);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (error === undefined) return this.props.children;
    const message =
      error instanceof Error ? error.stack ?? error.message : String(error);
    return (
      <div className="clean-fatal">
        <h1>InfinityOS Clean Shell</h1>
        <p>The clean shell could not start.</p>
        <pre>{message}</pre>
        <button
          className="clean-btn primary"
          type="button"
          onClick={() => globalThis.location?.reload()}
        >
          Reload shell
        </button>
      </div>
    );
  }
}

export type CleanShellProps = { domicile: Domicile };

/** The clean shell as a React component, for embedding and tests. */
export const CleanShell = ({ domicile }: CleanShellProps) => (
  <DomicileProvider domicile={domicile}>
    <FailureBoundary>
      <CleanShellApp domicile={domicile} />
    </FailureBoundary>
  </DomicileProvider>
);

/** Render the clean shell into `root` synchronously; returns its React root. */
export const mountCleanShell = (root: HTMLElement, domicile: Domicile): Root => {
  const reactRoot = createRoot(root);
  flushSync(() => {
    reactRoot.render(<CleanShell domicile={domicile} />);
  });
  return reactRoot;
};

const renderFatal = (root: HTMLElement, error: unknown): void => {
  const message =
    error instanceof Error ? error.stack ?? error.message : String(error);
  try {
    const doc = root.ownerDocument;
    const wrapper = doc.createElement("div");
    wrapper.className = "clean-fatal";
    const title = doc.createElement("h1");
    title.textContent = "InfinityOS Clean Shell";
    const lead = doc.createElement("p");
    lead.textContent = "The clean shell could not start.";
    const pre = doc.createElement("pre");
    pre.textContent = message;
    const button = doc.createElement("button");
    button.className = "clean-btn primary";
    button.type = "button";
    button.textContent = "Reload shell";
    button.addEventListener("click", () => globalThis.location?.reload());
    wrapper.append(title, lead, pre, button);
    root.replaceChildren(wrapper);
  } catch {
    root.textContent = `InfinityOS Clean Shell: ${message}`;
  }
};

/** Domicile's Shell entry point: `(root, domicile) => void`. */
export const Shell = (root: HTMLElement, domicile: Domicile): void => {
  try {
    mountCleanShell(root, domicile);
  } catch (error) {
    console.error("infinityos-clean: shell failed to start", error);
    renderFatal(root, error);
  }
};
