// Outlook cells for the Explore table and shared state notes for the Explore
// and Compare outlook surfaces (docs/spec-forecasting.md, States).
import { OUTLOOK_LOAD_ERROR_COPY, OUTLOOK_LOAD_ERROR_TITLE } from "../../data/contract/projections";
import { ConfidenceTag } from "../scores/ConfidenceTag";
import { OutlookChip } from "../scores/OutlookChip";
import { expectedChange } from "../../data/contract/projections";
import type { MetaConfidence, OutlookRecord } from "../../data/contract/types";
import type { OutlookSurfaceStatus } from "./useOutlookSurface";

/** "+2.1", "-3.5", "0.0". Null without a forecast. */
export function formatExpectedChange(change: number | null): string | null {
  if (change === null) return null;
  if (change === 0) return "0.0";
  return `${change > 0 ? "+" : ""}${change.toFixed(1)}`;
}

function Loading() {
  return <span className="outlook-cell-loading" aria-hidden="true" />;
}

const NO_VALUE = <span className="outlook-none">–</span>;

/** The chip cell and the expected change cell of one Explore row. */
export function OutlookCells({
  status,
  record,
  rules,
  changeTitle,
}: {
  status: Exclude<OutlookSurfaceStatus, "disabled">;
  record: OutlookRecord | null;
  /** meta.projections.confidence, absent before schemaVersion 1.3.0. */
  rules?: MetaConfidence | null;
  changeTitle: string;
}) {
  if (status === "loading") {
    return (
      <>
        <td><Loading /></td>
        <td><Loading /></td>
      </>
    );
  }
  if (status === "error") {
    return (
      <>
        <td>{NO_VALUE}</td>
        <td>{NO_VALUE}</td>
      </>
    );
  }
  const change = formatExpectedChange(expectedChange(record));
  return (
    <>
      <td>
        <OutlookChip record={record} />
        <ConfidenceTag record={record} rules={rules} />
      </td>
      <td className="outlook-change" title={change === null ? undefined : changeTitle}>
        {change ?? NO_VALUE}
      </td>
    </>
  );
}

/** Loading and error notes. Renders nothing when ready or disabled. */
export function OutlookStateNote({ status, onRetry }: { status: OutlookSurfaceStatus; onRetry: () => void }) {
  if (status === "loading") {
    return (
      <div className="state state--loading outlook-note" role="status" aria-live="polite">
        <span className="small">Loading forecasts</span>
        <div className="bar" aria-hidden="true" />
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="state state--error outlook-note" role="alert">
        <p className="small">{OUTLOOK_LOAD_ERROR_TITLE}. {OUTLOOK_LOAD_ERROR_COPY}</p>
        <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  return null;
}
