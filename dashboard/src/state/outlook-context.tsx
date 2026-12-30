// Lazy loading of projections.json (docs/data-contract.md section 8). The
// file is fetched the first time an outlook surface calls request(), so the
// first map load is unchanged and the historical dashboard works when the
// file fails to load.
import { PropsWithChildren, createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

import { loadProjections } from "../data/contract/loaders";
import { outlooksAvailable } from "../data/contract/projections";
import type { MetaPayload, ProjectionsPayload } from "../data/contract/types";

export type OutlookLoadState = "idle" | "loading" | "ready" | "error" | "disabled";

export type OutlookContextValue = {
  state: OutlookLoadState;
  data: ProjectionsPayload | null;
  error: string | null;
  /** Starts the fetch when idle or after an error; does nothing otherwise. */
  request: () => void;
};

const OutlookContext = createContext<OutlookContextValue | null>(null);

type Props = PropsWithChildren<{ meta: MetaPayload; baseUrl: string }>;

export function OutlookProvider({ meta, baseUrl, children }: Props) {
  // Off when the release has forecasts off or no indicator passed the publish
  // test: every outlook surface then shows its disabled state.
  const enabled = outlooksAvailable(meta);
  const [state, setState] = useState<OutlookLoadState>(enabled ? "idle" : "disabled");
  const [data, setData] = useState<ProjectionsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const request = useCallback(() => {
    if (!enabled || inFlight.current) return;
    if (state === "ready" || state === "loading") return;
    inFlight.current = true;
    setState("loading");
    setError(null);
    loadProjections(baseUrl, meta)
      .then((payload) => {
        setData(payload);
        setState("ready");
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not load forecasts");
        setState("error");
      })
      .finally(() => {
        inFlight.current = false;
      });
  }, [enabled, state, baseUrl, meta]);

  const value = useMemo(() => ({ state, data, error, request }), [state, data, error, request]);
  return <OutlookContext.Provider value={value}>{children}</OutlookContext.Provider>;
}

export function useOutlooks(): OutlookContextValue {
  const ctx = useContext(OutlookContext);
  if (!ctx) throw new Error("useOutlooks must be used within OutlookProvider");
  return ctx;
}
