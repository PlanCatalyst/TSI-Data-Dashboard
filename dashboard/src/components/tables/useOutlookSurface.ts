// What an outlook surface (Explore column, Compare table) should draw right
// now. Asks for projections.json once when the surface mounts; scores never
// wait on it.
import { useEffect } from "react";

import { useOutlooks } from "../../state/outlook-context";
import type { MetaPayload, OutlookRecord, ProjectionsPayload } from "../../data/contract/types";
import { getOutlook, indicatorOutlookStatus } from "../../data/contract/projections";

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

/** A held-back indicator, for payloads that carry no record for it. */
const HELD_BACK_RECORD: OutlookRecord = {
  status: "held_back",
  lastYear: null,
  lastValue: null,
  years: null,
  value: null,
  lo: null,
  hi: null,
  p: null,
  outlook: null,
};

/** The record to draw: the payload's own, or "held back" when meta says the indicator is. */
export function outlookRecordFor(
  data: ProjectionsPayload | null,
  meta: MetaPayload,
  iso3: string,
  indicatorKey: string,
): OutlookRecord | null {
  const record = getOutlook(data, iso3, indicatorKey);
  if (record) return record;
  return indicatorOutlookStatus(meta, indicatorKey) === "held_back" ? HELD_BACK_RECORD : null;
}
