// Confidence tag (design system: Badge, confidence variant). Says in words how
// much an outlook label can be relied on, with the first check it missed.
import { CONFIDENCE_TEXT, confidenceReasons, outlookConfidence } from "../../data/contract/projections";
import type { MetaConfidence, OutlookRecord } from "../../data/contract/types";

type Props = {
  record: OutlookRecord | null | undefined;
  /** meta.projections.confidence; without it there is no tag. */
  rules: MetaConfidence | null | undefined;
};

export function ConfidenceTag({ record, rules }: Props) {
  const level = outlookConfidence(record);
  if (!level || !rules) return null;
  const reason = confidenceReasons(record, rules)[0];
  return (
    <span className="conf">
      <span className="badge badge--conf">{CONFIDENCE_TEXT[level]} confidence</span>
      {reason && <> <span className="conf__why">{reason.short}</span></>}
    </span>
  );
}
