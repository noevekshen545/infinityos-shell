/**
 * React entry view for the full InfinityOS shell.
 *
 * React owns the desktop mount and lifecycle; the long-lived InfinityShell
 * instance is created inside a React effect against a dedicated host element
 * so every existing app/window/companion integration keeps working while the
 * shell entry and any new UI can use React hooks, context and the new
 * Domicile APIs. Cleanup destroys timers/listeners when React unmounts.
 */

import { useEffect, useRef } from "react";
import type { DomicileLike } from "../core";
import { InfinityShell } from "../shell";
import { useDomicile } from "./sdk-react";

export const Desktop = () => {
  const domicile = useDomicile<DomicileLike>();
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;
    const shell = new InfinityShell(domicile, host);
    return () => {
      try {
        shell.destroy();
      } catch (error) {
        console.warn("infinity-domicile: shell teardown failed", error);
      }
    };
  }, [domicile]);

  return <div ref={hostRef} className="infinity-react-shell-host" style={{ display: "contents" }} />;
};

export default Desktop;
