// Legend for the map's outlook view (design system: Legend, map overlay).
// Each class is named beside its colour with its country count; Uncertain
// uses the same hatch as the map. With confidence levels, each direction has
// one swatch per level. Loading and fetch errors take the same box.
import type { ReactNode } from "react";

import {
  CONFIDENCE_LEVELS,
  CONFIDENCE_TEXT,
  OUTLOOK_CLASSES,
  OUTLOOK_TEXT,
  RATED_OUTLOOKS,
  type OutlookClass,
  type RatedOutlook,
} from "../../data/contract/projections";
import type { Indicator, MetaPayload, OutlookConfidence } from "../../data/contract/types";
import type { OutlookLoadState } from "../../state/outlook-context";
import { ErrorState } from "../states/ErrorState";
import { LoadingState } from "../states/LoadingState";
import { OUTLOOK_LOAD_ERROR_COPY, OUTLOOK_LOAD_ERROR_TITLE } from "../../data/contract/projections";
import { OUTLOOK_SOLID_FILL, outlookFill } from "./outlook-map";

type Props = {
  meta: MetaPayload;
  indicator: Indicator | null;
  state: OutlookLoadState;
  counts: Record<OutlookClass, number>;
  /** Counts per direction and level; used when the release has confidence levels. */
  levels: Record<RatedOutlook, Record<OutlookConfidence, number>>;
  onRetry: () => void;
};

export function OutlookLegend({ meta, indicator, state, counts, levels, onRetry }: Props) {
  const rated = !!meta.projections.confidence;
  const rows = rated ? OUTLOOK_CLASSES.filter((c) => c === "uncertain" || c === "none") : OUTLOOK_CLASSES;
  let body: ReactNode;
  if (state === "error") {
    body = <ErrorState title={OUTLOOK_LOAD_ERROR_TITLE} message={OUTLOOK_LOAD_ERROR_COPY} onRetry={onRetry} />;
  } else if (state !== "ready") {
    body = <LoadingState message="Loading forecasts" />;
  } else {
    body = (
      <>
        <p className="small">
          Forecast change in score, {meta.projections.lastObservedYear} to {meta.projections.outlookYear}
        </p>
        {rated && (
          <table className="legend-matrix" aria-label="Countries by outlook and confidence">
            <thead>
              <tr>
                <th scope="col">Confidence</th>
                {CONFIDENCE_LEVELS.map((level) => (
                  <th key={level} scope="col">{CONFIDENCE_TEXT[level]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {RATED_OUTLOOKS.map((label) => (
                <tr key={label}>
                  <th scope="row">{OUTLOOK_TEXT[label]}</th>
                  {CONFIDENCE_LEVELS.map((level) => (
                    <td key={level}>
                      <i style={{ background: outlookFill(label, "", level) }} aria-hidden="true" />
                      {levels[label][level]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="legend-ramp">
          {rows.map((cls) => (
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
        {indicator?.rawDirection === "lower_is_better" && (
          <p className="small legend-direction">Lower is better. Worsening means the rate is forecast to rise.</p>
        )}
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
