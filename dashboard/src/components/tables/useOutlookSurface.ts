// What an outlook surface (Explore column, Compare table) should draw right
// now. Asks for projections.json once when the surface mounts; scores never
// wait on it.
import { useEffect } from "react";

import { useOutlooks } from "../../state/outlook-context";
import type { ProjectionsPayload } from "../../data/contract/types";

export type OutlookSurfaceStatus = "disabled" | "loading" | "error" | "ready";

export type OutlookSurface = {
  status: OutlookSurfaceStatus;
  data: ProjectionsPayload | null;
  retry: () => void;
};

export function useOutlookSurface(): OutlookSurface {
  const { state, data, request } = useOutlooks();

  // Once, on mount. request() starts a new fetch after an error, so it must
  // not run again when the state changes to "error".
  useEffect(() => {
    request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let status: OutlookSurfaceStatus;
  if (state === "disabled") status = "disabled";
  else if (state === "error") status = "error";
  else if (state === "ready" && data) status = "ready";
  else status = "loading";

  return { status, data, retry: request };
}
