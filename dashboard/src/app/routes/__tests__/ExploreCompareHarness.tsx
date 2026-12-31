// Shared test harness for the Explore and Compare outlook tests. The dashboard
// context is replaced by fixtures; the real OutlookProvider runs against a
// stubbed fetch so loading, error and retry behave as in the app.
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

export function resetHarness() {
  setOutlookIndicator(null);
  vi.unstubAllGlobals();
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
}

export function stubFetchOk(payload: ProjectionsPayload = makeProjections()) {
  const fn = vi.fn(async () => ({ ok: true, status: 200, json: async () => payload }) as Response);
  vi.stubGlobal("fetch", fn);
  return fn;
}

/** A fetch that fails until `state.ok` is set to true. */
export function stubFetchFlaky() {
  const state = { ok: false };
  const fn = vi.fn(
    async () => ({ ok: state.ok, status: state.ok ? 200 : 503, json: async () => makeProjections() }) as Response,
  );
  vi.stubGlobal("fetch", fn);
  return { state, fn };
}

export function stubFetchPending() {
  const fn = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", fn);
  return fn;
}

export function renderPage(ui: ReactElement, meta: MetaPayload = makeMeta(), data: Partial<DashboardValue> = {}) {
  dashboard.current = { meta, countries: makeCountries(), timeseries: makeTimeseries(), reload: async () => {}, ...data };
  return render(
    <MemoryRouter>
      <OutlookProvider meta={meta} baseUrl="/v1">
        {ui}
      </OutlookProvider>
    </MemoryRouter>,
  );
}
