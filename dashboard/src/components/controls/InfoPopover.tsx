import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { placePopover } from "./place-popover";

const WIDTH = 320;

type Props = {
  /** Accessible name of the button, e.g. "Details for Population density". */
  label: string;
  title: string;
  children: ReactNode;
};

/**
 * Info pop-over (design system: "Info pop-over"). An "i" button that opens the
 * detail behind a short summary. The surface is drawn in <body> because the
 * country panel scrolls and its disclosures clip their overflow. It sits beside
 * the nearest [data-pop-anchor] ancestor of the button. It closes on
 * Escape, a second press, a press outside, Tab past its last link, or a scroll.
 */
export function InfoPopover({ label, title, children }: Props) {
  const titleId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0, maxHeight: 0 });

  const closeToButton = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    if (!open || !button.current || !surface.current) return;
    const anchor = button.current.closest("[data-pop-anchor]") ?? button.current;
    const header = document.querySelector(".app-header")?.getBoundingClientRect().bottom ?? 0;
    const el = surface.current;
    setPlace(
      placePopover(
        button.current.getBoundingClientRect(),
        anchor.getBoundingClientRect(),
        // Full height of the content, before any limit applies.
        { width: el.offsetWidth, height: el.scrollHeight + el.offsetHeight - el.clientHeight },
        { top: Math.max(0, header), bottom: window.innerHeight, left: 0, right: window.innerWidth },
      ),
    );
    surface.current.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const inSurface = (t: EventTarget | null) => t instanceof Node && !!surface.current?.contains(t);
    const onDown = (e: PointerEvent) => {
      if (!inSurface(e.target) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (!inSurface(e.target)) setOpen(false);
    };
    const onResize = () => setOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      closeToButton();
      return;
    }
    if (e.key !== "Tab") return;
    const stops = [...(surface.current?.querySelectorAll<HTMLElement>("a[href], button") ?? [])];
    const at = document.activeElement;
    const leaving = e.shiftKey
      ? at === surface.current || at === stops[0]
      : stops.length === 0 || at === stops[stops.length - 1];
    if (leaving) {
      e.preventDefault();
      closeToButton();
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="btn btn--ghost btn--icon btn--sm"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
          <circle cx={8} cy={8} r={6.5} />
          <path d="M8 7.25v4M8 4.5v.75" strokeLinecap="round" />
        </svg>
      </button>
      {open &&
        createPortal(
          <div
            ref={surface}
            role="dialog"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="info-pop"
            style={{ ...place, width: WIDTH }}
            onKeyDown={onKeyDown}
          >
            <div className="info-pop-title" id={titleId}>{title}</div>
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
