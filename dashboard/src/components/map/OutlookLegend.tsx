// Legend for the map's outlook view (design system: Legend, map overlay).
// Each class is named beside its colour with its country count; Uncertain
// uses the same hatch as the map. Loading and fetch errors take the same box.
import type { ReactNode } from "react";

import {
  OUTLOOK_CLASSES,
  OUTLOOK_TEXT,
  type OutlookClass,
} from "../../data/contract/projections";
import type { Indicator, MetaPayload } from "../../data/contract/types";
import type { OutlookLoadState } from "../../state/outlook-context";
import { ErrorState } from "../states/ErrorState";
import { LoadingState } from "../states/LoadingState";
import { OUTLOOK_LOAD_ERROR_COPY, OUTLOOK_LOAD_ERROR_TITLE } from "../../data/contract/projections";
import { OUTLOOK_SOLID_FILL } from "./outlook-map";

type Props = {
  meta: MetaPayload;
  indicator: Indicator | null;
  state: OutlookLoadState;
  counts: Record<OutlookClass, number>;
  onRetry: () => void;
};

export function OutlookLegend({ meta, indicator, state, counts, onRetry }: Props) {
  let body: ReactNode;
  if (state === "error") {
    body = <ErrorState title={OUTLOOK_LOAD_ERROR_TITLE} message={OUTLOOK_LOAD_ERROR_COPY} onRetry={onRetry} />;
  } else if (state !== "ready") {
    body = <LoadingState message="Loading forecasts" />;
  } else {
    body = (
      <>
        <p className="small">
          Expected change in score, {meta.projections.lastObservedYear} to {meta.projections.outlookYear}
        </p>
        <div className="legend-ramp">
          {OUTLOOK_CLASSES.map((cls) => (
            <div key={cls} className="row">
              {cls === "uncertain" ? (
                <i className="outlook-hatch" aria-hidden="true" />
              ) : (
                <i style={{ background: OUTLOOK_SOLID_FILL[cls] }} aria-hidden="true" />
              )}
              <span>{OUTLOOK_TEXT[cls]}</span>
              <span className="small">{counts[cls]}</span>
            </div>
          ))}
        </div>
        <p className="small legend-help">Click a country to see its chart.</p>
      </>
    );
  }

  return (
    <div className="legend map-legend map-legend--outlook" aria-label="Map legend">
      <span className="eyebrow">{indicator?.label ?? "Outlook"}</span>
      {body}
    </div>
  );
}
