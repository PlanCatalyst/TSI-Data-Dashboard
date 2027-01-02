// Checks that the map keeps its view when its size changes: the country the
// reader zoomed into stays at the centre instead of leaving the frame.
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import * as d3 from "d3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import atlasText from "../../../../public/geo/countries-110m.json?raw";
import countriesText from "../../../../public/v1/countries.json?raw";
import type { CountriesPayload } from "../../../data/contract/types";
import { WorldChoropleth } from "../WorldChoropleth";

const countries = JSON.parse(countriesText) as CountriesPayload;

let size: { w: number; h: number };
let notifyResize: () => void;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        notifyResize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("fetch", async () => new Response(atlasText));
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, size.w, size.h),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function resize(to: typeof size) {
  size = to;
  act(() => notifyResize());
}

async function renderMap(at: typeof size) {
  size = at;
  const props = { countries, getScore: () => 50, onSelect: () => {}, regionLabel: {}, pillars: [] };
  const { container, rerender } = render(<WorldChoropleth {...props} selectedIso3={null} />);
  const shape = (iso3: string) => container.querySelector(`path[data-iso3="${iso3}"]`)!;
  await waitFor(() => expect(shape("IND")).not.toBeNull());
  const svg = container.querySelector("svg")!;
  return {
    svg,
    select(iso3: string) {
      fireEvent.click(shape(iso3));
      rerender(<WorldChoropleth {...props} selectedIso3={iso3} />);
    },
    /** Where a place is drawn, as a distance from the centre of the map in pixels. */
    offCentre([lon, lat]: [number, number]) {
      const [x, y] = d3
        .geoNaturalEarth1()
        .scale(size.w / 6)
        .translate([size.w / 2, size.h / 2])([lon, lat])!;
      const [sx, sy] = d3.zoomTransform(svg).apply([x, y]);
      return Math.hypot(sx - size.w / 2, sy - size.h / 2);
    },
    drawn: () => svg.querySelector("g")!.getAttribute("transform"),
  };
}

/** Longer than the 600 ms zoom to a country. */
const zoomEnded = () => new Promise((done) => setTimeout(done, 800));

const INDIA: [number, number] = [82, 21];
const DESKTOP = { w: 840, h: 702 };
const PHONE = { w: 390, h: 300 };
const PHONE_SIDEWAYS = { w: 780, h: 360 };

describe("WorldChoropleth on resize", () => {
  it.each([
    ["desktop to phone", DESKTOP, PHONE],
    ["phone turned sideways", PHONE, PHONE_SIDEWAYS],
  ])("keeps the selected country at the centre: %s", async (_name, from, to) => {
    const map = await renderMap(from);
    map.select("IND");
    await zoomEnded();
    const { k } = d3.zoomTransform(map.svg);
    expect(k).toBeGreaterThan(3);
    expect(map.offCentre(INDIA)).toBeLessThan(from.w * 0.1);

    resize(to);

    expect(map.offCentre(INDIA)).toBeLessThan(to.w * 0.1);
    expect(d3.zoomTransform(map.svg).k).toBe(k);
    expect(map.drawn()).toBe(d3.zoomTransform(map.svg).toString());
  });

  it.each([
    ["before the zoom to it starts", 1],
    ["during the zoom to it", 1.1],
  ])("ends on the country when the size changes %s", async (_name, zoomed) => {
    const map = await renderMap(DESKTOP);
    map.select("IND");
    await waitFor(() => expect(d3.zoomTransform(map.svg).k).toBeGreaterThanOrEqual(zoomed));

    resize(PHONE);
    await zoomEnded();

    expect(d3.zoomTransform(map.svg).k).toBeGreaterThan(3);
    expect(map.offCentre(INDIA)).toBeLessThan(PHONE.w * 0.1);
  });

  it("leaves the whole-world view as it is", async () => {
    const map = await renderMap(DESKTOP);
    resize(PHONE);
    const { k, x, y } = d3.zoomTransform(map.svg);
    expect([k, x, y]).toEqual([1, 0, 0]);
  });
});
