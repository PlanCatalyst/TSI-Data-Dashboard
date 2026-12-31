// Outlook chip (design system: Chip, outlook variant). Label first, then the
// chance of that outcome; Uncertain names its most likely outcome.
import {
  HELD_BACK_COPY,
  OUTCOME_SENTENCE,
  OUTLOOK_TEXT,
  UX_UNAVAILABLE_COPY,
  formatChance,
  leadingChance,
  outlookClass,
} from "../../data/contract/projections";
import type { OutlookRecord } from "../../data/contract/types";

type Props = {
  record: OutlookRecord | null | undefined;
  /** False where the chance is one step away, as on the country panel cards. */
  showChance?: boolean;
};

export function OutlookChip({ record, showChance = true }: Props) {
  const cls = outlookClass(record);

  if (cls === "none") {
    const heldBack = record?.status === "held_back";
    const text = heldBack ? "Not forecast" : "Unavailable";
    const title = heldBack ? HELD_BACK_COPY : UX_UNAVAILABLE_COPY;
    return (
      <span className="chip chip--none" title={title} aria-label={title}>
        {text}
      </span>
    );
  }

  const lead = leadingChance(record)!;
  const chance = formatChance(lead.chance);
  const chanceText = cls === "uncertain" ? `${chance} ${lead.outcome}` : chance;
  const label = `${OUTLOOK_TEXT[cls]}: ${chance} ${OUTCOME_SENTENCE[lead.outcome]}`;

  return (
    <span className={`chip chip--${cls}`} aria-label={label} role="img">
      {OUTLOOK_TEXT[cls]}
      {showChance && <> <span className="chip__chance">{chanceText}</span></>}
    </span>
  );
}
