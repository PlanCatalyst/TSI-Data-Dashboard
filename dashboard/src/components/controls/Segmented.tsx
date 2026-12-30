import { useId } from "react";

type Option<T extends string> = {
  value: T;
  label: string;
  /** Shown but not selectable (aria-disabled); the caller shows why next to the control. */
  disabled?: boolean;
};

/**
 * Segmented control (design system: "Segmented control"). A row of mutually exclusive toggle buttons. Arrow keys move between them
 * (radio group semantics) and every state has a visible focus ring. A disabled option stays
 * visible and focusable for screen readers, is skipped by the arrow keys and ignores clicks.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  function onKey(e: React.KeyboardEvent<HTMLButtonElement>, i: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const step = e.key === "ArrowRight" ? 1 : options.length - 1;
    let next = (i + step) % options.length;
    while (options[next].disabled && next !== i) next = (next + step) % options.length;
    if (next === i) return;
    onChange(options[next].value);
    const btn = document.getElementById(`${id}-${next}`);
    btn?.focus();
  }
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o, i) => (
        <button
          key={o.value}
          id={`${id}-${i}`}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className="seg-btn"
          aria-disabled={o.disabled ? true : undefined}
          onClick={() => {
            if (!o.disabled) onChange(o.value);
          }}
          onKeyDown={(e) => onKey(e, i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
