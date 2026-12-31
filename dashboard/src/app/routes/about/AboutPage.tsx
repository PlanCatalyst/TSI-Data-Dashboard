import { useEffect } from "react";
import { useLocation, useParams } from "react-router-dom";

import { SECTIONS, resolveAnchor } from "../../../content/about";
import { AboutSection } from "./AboutSection";
import { Rail } from "./Rail";
import { SourceGrid } from "./SourceGrid";
import { WikiProvider, useWiki } from "./WikiContext";

/** Marks the section nearest the top of the viewport as the one in view. */
function useScrollSpy(setActive: (id: string | null) => void) {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.wikiSection;
          if (!id) continue;
          if (e.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        const first = SECTIONS.find((s) => visible.has(s.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    document.querySelectorAll("[data-wiki-section]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [setActive]);
}

/** How long the page may stay unchanged before a deep link stops following its target. */
const SETTLE_MS = 4000;

/**
 * Opens and scrolls to the target named by the route (REQ9.2), then keeps it in
 * place while the page grows. Visuals above and around the target mount as they
 * come near the viewport, so one scroll would end at a position the target has
 * already left. Every change to the page checks the target again and corrects
 * the scroll only if it moved. It stops when the reader scrolls, presses a key
 * or clicks, or when the target is in the page and nothing has changed for
 * SETTLE_MS.
 */
function useDeepLink(anchor: string | undefined, locationKey: string) {
  const { setExpanded } = useWiki();
  useEffect(() => {
    const target = anchor ? resolveAnchor(anchor) : null;
    const page = document.querySelector<HTMLElement>(".wiki-page");
    if (!target || !page) return;
    if (target.opensDetail) setExpanded(target.section.id, true);

    let landed: { el: HTMLElement; top: number; cutShort: boolean } | null = null;
    let settle = 0;

    const align = () => {
      // A card or a block may not be in the page yet; its section always is.
      const found = document.getElementById(target.targetId);
      const el = found ?? document.getElementById(target.section.id);
      if (!el) return;
      const moved = landed?.el !== el || Math.abs(el.getBoundingClientRect().top - landed.top) > 1;
      if (!moved && !landed?.cutShort) return;
      el.scrollIntoView({ block: "start", behavior: "instant" });
      if (found && landed?.el !== found) {
        const focusable = found === document.getElementById(target.section.id) ? document.getElementById(`${target.section.id}-h`) : (found.closest("button") ?? found);
        focusable?.focus({ preventScroll: true });
      }
      const root = document.documentElement;
      const bottom = root.scrollHeight - window.innerHeight;
      landed = { el, top: el.getBoundingClientRect().top, cutShort: bottom > 0 && window.scrollY >= bottom - 1 };
      window.clearTimeout(settle);
      // Until the target itself is in the page, keep waiting for it.
      if (found) settle = window.setTimeout(stop, SETTLE_MS);
    };

    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(align);
    const mutation = new MutationObserver(align);
    const readerActs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const stop = () => {
      window.clearTimeout(settle);
      resize?.disconnect();
      mutation.disconnect();
      readerActs.forEach((type) => window.removeEventListener(type, stop));
    };

    align();
    resize?.observe(page);
    mutation.observe(page, { childList: true, subtree: true });
    readerActs.forEach((type) => window.addEventListener(type, stop, { passive: true }));
    return stop;
    // Re-run on every navigation to an anchor, including the same one twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor, locationKey]);
}

function AboutInner({ anchor }: { anchor: string | undefined }) {
  const { railOpen, setActiveId } = useWiki();
  const location = useLocation();
  useScrollSpy(setActiveId);
  useDeepLink(anchor, location.key);

  return (
    <div className="wiki-page">
      <SourceGrid />
      <div className="wiki" data-rail={railOpen}>
        <Rail />
        <div className="wiki-main">
          {SECTIONS.map((s) => (
            <AboutSection key={s.id} s={s} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function AboutPage() {
  const { section } = useParams<{ section?: string }>();
  const { key } = useLocation();
  return (
    <WikiProvider anchor={section} visit={key}>
      <AboutInner anchor={section} />
    </WikiProvider>
  );
}
