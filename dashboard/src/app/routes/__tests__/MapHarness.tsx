// Test harness for the Map page outlook view. The dashboard context is
// replaced by the shared outlook fixtures, the real OutlookProvider runs
// against a stubbed fetch, and the world atlas is a small topology with one
// square per fixture country plus one shape that is not a country.
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import type { CountriesPayload, MetaPayload, ProjectionsPayload, TimeseriesPayload } from "../../../data/contract/types";
import { OutlookProvider } from "../../../state/outlook-context";
import { setOutlookIndicator } from "../../../state/outlook-session";
import { makeCountries, makeMeta, makeProjections, makeTimeseries } from "../../../test/fixtures/outlooks";

type DashboardValue = {
  meta: MetaPayload | null;
  countries: CountriesPayload;
  timeseries: TimeseriesPayload;
  reload: () => Promise<void>;
};

export const dashboard: { current: DashboardValue } = {
  current: { meta: makeMeta(), countries: makeCountries(), timeseries: makeTimeseries(), reload: async () => {} },
};

/** Numeric ids of the fixture countries (makeCountries gives 100 + index) plus 999, which is no country. */
export const SHAPE_IDS = [100, 101, 102, 103, 104, 105, 999];

/** One clockwise square per shape, 10 degrees apart, as a topology without a transform. */
export function tinyTopology() {
  return {
    type: "Topology",
    objects: {
      countries: {
        type: "GeometryCollection",
        geometries: SHAPE_IDS.map((id, i) => ({ type: "Polygon", id: String(id), arcs: [[i]], properties: {} })),
      },
    },
    arcs: SHAPE_IDS.map((_, i) => {
      const x = -60 + i * 15;
      return [
        [x, 0],
        [x, 8],
        [x + 8, 8],
        [x + 8, 0],
        [x, 0],
      ];
    }),
  };
}

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

export function resetHarness() {
  setOutlookIndicator(null);
  vi.unstubAllGlobals();
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  // jsdom has no matchMedia; useReveal reads it. Reduced motion skips the animation.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  }));
  Element.prototype.scrollIntoView = vi.fn();
}

type ProjectionsMode = "ok" | "fail" | "pending";

/**
 * Serves the world atlas and projections.json. `state.projections` can be
 * changed during a test (a failed fetch followed by a working retry).
 */
export function stubFetch(mode: ProjectionsMode = "ok", payload: ProjectionsPayload = makeProjections()) {
  const state = { projections: mode };
  const fn = vi.fn((url: string) => {
    if (url.includes("countries-110m.json")) {
      return Promise.resolve({ ok: true, status: 200, json: async () => tinyTopology() } as Response);
    }
    if (state.projections === "pending") return new Promise<Response>(() => {});
    const ok = state.projections === "ok";
    return Promise.resolve({ ok, status: ok ? 200 : 503, json: async () => payload } as Response);
  });
  vi.stubGlobal("fetch", fn);
  return { state, fn, projectionCalls: () => fn.mock.calls.filter(([u]) => String(u).includes("projections.json")).length };
}

export function renderWithOutlooks(ui: ReactElement, meta: MetaPayload = makeMeta()) {
  dashboard.current = { meta, countries: makeCountries(), timeseries: makeTimeseries(), reload: async () => {} };
  return render(
    <MemoryRouter>
      <OutlookProvider meta={meta} baseUrl="/v1">
        {ui}
      </OutlookProvider>
    </MemoryRouter>,
  );
}
