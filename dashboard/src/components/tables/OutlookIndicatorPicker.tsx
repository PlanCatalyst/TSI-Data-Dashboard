// Indicator picker for the Explore outlook column. A native select: the list
// has dozens of indicators, too many for a segmented control.
import { useId } from "react";

import { indicatorOutlookStatus } from "../../data/contract/projections";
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
  const optionLabel = (key: string, label: string) =>
    indicatorOutlookStatus(meta, key) === "held_back" ? `${label} (not forecast)` : label;
  const pillarKeys = new Set(meta.pillars.map((p) => p.key));
  const ungrouped = meta.indicators.filter((i) => !pillarKeys.has(i.pillar));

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
          const items = meta.indicators.filter((i) => i.pillar === p.key);
          if (items.length === 0) return null;
          return (
            <optgroup key={p.key} label={p.label}>
              {items.map((i) => (
                <option key={i.key} value={i.key}>{optionLabel(i.key, i.label)}</option>
              ))}
            </optgroup>
          );
        })}
        {ungrouped.map((i) => (
          <option key={i.key} value={i.key}>{optionLabel(i.key, i.label)}</option>
        ))}
      </select>
    </div>
  );
}
