// Indicator picker for the Explore outlook column. A native select: the list
// has dozens of indicators, too many for a segmented control. It lists only
// indicators with a published forecast, so no pick shows an empty column.
import { useId } from "react";

import { forecastIndicators } from "../../data/contract/projections";
import type { MetaPayload } from "../../data/contract/types";

export function OutlookIndicatorPicker({
  meta,
  value,
  onChange,
  disabled,
  describedBy,
}: {
  meta: MetaPayload;
  value: string | null;
  onChange: (key: string) => void;
  disabled?: boolean;
  describedBy?: string;
}) {
  const id = useId();
  const options = forecastIndicators(meta);
  const pillarKeys = new Set(meta.pillars.map((p) => p.key));
  const ungrouped = options.filter((i) => !pillarKeys.has(i.pillar));

  return (
    <div className="field outlook-picker">
      <label className="fbar-lbl" htmlFor={id}>Outlook indicator</label>
      <select
        id={id}
        value={value ?? ""}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
      >
        {meta.pillars.map((p) => {
          const items = options.filter((i) => i.pillar === p.key);
          if (items.length === 0) return null;
          return (
            <optgroup key={p.key} label={p.label}>
              {items.map((i) => (
                <option key={i.key} value={i.key}>{i.label}</option>
              ))}
            </optgroup>
          );
        })}
        {ungrouped.map((i) => (
          <option key={i.key} value={i.key}>{i.label}</option>
        ))}
      </select>
    </div>
  );
}
