import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeCountries, makeMeta, makeTimeseries } from "../../../../test/fixtures/outlooks";
import { AboutPage } from "../AboutPage";

vi.mock("../../../../state/dashboard-context", () => {
  const value = { meta: makeMeta(), countries: makeCountries(), timeseries: makeTimeseries(), reload: async () => {} };
  return { useDashboardData: () => value };
});

vi.mock("../../../../state/outlook-context", () => {
  const value = { state: "idle", data: null, error: null, request: () => {} };
  return { useOutlooks: () => value };
});

/** Observers the page created; `grow` reports a new page height to all of them. */
let observers: Array<() => void> = [];
/** Distance of every element from the top of the page, as if the sections above had this height. */
let above = 1000;
let scrolled: Array<{ id: string; above: number }> = [];

const grow = (to: number) =>
  act(() => {
    above = to;
    observers.forEach((notify) => notify());
  });

beforeEach(() => {
  window.localStorage.clear();
  observers = [];
  scrolled = [];
  above = 1000;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private cb: () => void) {}
      observe() {
        observers.push(this.cb);
      }
      disconnect() {
        observers = observers.filter((o) => o !== this.cb);
      }
    },
  );
  Element.prototype.getBoundingClientRect = function () {
    return { top: above, bottom: above, left: 0, right: 0, width: 0, height: 0, x: 0, y: above, toJSON: () => ({}) } as DOMRect;
  };
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push({ id: this.id, above });
  };
});
const rect = Element.prototype.getBoundingClientRect;
const into = Element.prototype.scrollIntoView;
afterEach(() => {
  vi.unstubAllGlobals();
  Element.prototype.getBoundingClientRect = rect;
  Element.prototype.scrollIntoView = into;
});

function open(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/about/${id}`]}>
      <Routes>
        <Route path="/about/:section" element={<AboutPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const last = () => scrolled[scrolled.length - 1];

describe("Deep links into the About page", () => {
  it("scrolls again when sections above the target grow after the first scroll", async () => {
    open("blank-kinds");
    await waitFor(() => expect(last()).toEqual({ id: "blank-kinds", above: 1000 }));
    grow(5400);
    expect(last()).toEqual({ id: "blank-kinds", above: 5400 });
  });

  it("does not scroll again when only content below the target grows", async () => {
    open("blank-kinds");
    await waitFor(() => expect(last()?.id).toBe("blank-kinds"));
    const before = scrolled.length;
    grow(1000);
    expect(scrolled).toHaveLength(before);
  });

  it("stops following the target once the reader scrolls", async () => {
    open("blank-kinds");
    await waitFor(() => expect(last()?.id).toBe("blank-kinds"));
    const before = scrolled.length;
    act(() => void window.dispatchEvent(new Event("wheel")));
    grow(5400);
    expect(scrolled).toHaveLength(before);
  });

  it("moves focus to the target", async () => {
    open("blank-kinds");
    await waitFor(() => expect(document.activeElement?.id).toBe("blank-kinds"));
  });

  it("opens a card in the gallery of odd charts", async () => {
    open("oddity-regional-gaps");
    await screen.findByText("A regional line has gaps");
    grow(2000);
    expect(last()).toEqual({ id: "oddity-regional-gaps", above: 2000 });
  });

  it("still scrolls to a card that loads after the page has been unchanged for a while", async () => {
    const near: Array<() => void> = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private cb: (entries: Array<{ isIntersecting: boolean; target: Element }>) => void) {}
        observe(target: Element) {
          near.push(() => this.cb([{ isIntersecting: true, target }]));
        }
        disconnect() {}
      },
    );
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      open("oddity-regional-gaps");
      expect(last()?.id).toBe("odd-charts");
      act(() => void vi.advanceTimersByTime(10_000));
    } finally {
      vi.useRealTimers();
    }
    act(() => near.forEach((show) => show()));
    await screen.findByText("A regional line has gaps");
    await waitFor(() => expect(last()?.id).toBe("oddity-regional-gaps"));
  });

  it("opens the row of a decision", async () => {
    open("decision-small-populations");
    const row = await screen.findByRole("button", { name: /Rates in very small countries swing/ });
    expect(row).toHaveAttribute("aria-expanded", "true");
    grow(2000);
    expect(last()).toEqual({ id: "decision-small-populations", above: 2000 });
  });
});
