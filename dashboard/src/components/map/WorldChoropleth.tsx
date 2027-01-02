import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import * as d3 from "d3";
import * as topojson from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { Feature, Geometry } from "geojson";

import type { CountryPayload } from "../../data/contract/types";
import { displayOverall } from "../../data/contract/selectors";
import { LoadingState } from "../states/LoadingState";
import { ErrorState } from "../states/ErrorState";

// World atlas published by topojson (world-atlas@2, countries-110m); keys
// countries by numeric ISO id. Self-hosted under public/geo/ rather than
// fetched from a CDN at runtime: a third-party CDN request is fragile inside
// the Wix iframe (CSP / ad-blockers) and would blank the map. Served from the
// same origin as the contract JSON. The served file is not the original: five
// disputed areas are edited, mostly to follow the United Nations. To refresh,
// download the original and run scripts/apply-un-boundaries.mjs on it (the
// edits and the commands are at the top of that script).
const WORLD_ATLAS_URL = "/geo/countries-110m.json";

// Colours are design-system tokens (--map-*), applied through style() so
// var() resolves. Direction is unchanged from v1: darker = higher score
// (lower need). Flipping to darker = higher need is an open question for the
// client (requirements v2, section 7); only the token order changes if so.
const NO_DATA_FILL = "var(--map-null)";
const DEFAULT_STROKE = "var(--map-stroke)";
/** Opacity of every other country while one is selected. */
const FADED = 0.2;

/** The hatch turned 45 degrees, scaled against the zoom so its stripes keep one width on screen. */
const hatchTransform = (k: number) => `rotate(45) scale(${1 / k})`;

// Five-bucket sequential ramp; keep order high to low.
export const MAP_COLOR_STOPS = [
  { min: 80, color: "var(--map-6)", label: "Very high", labelEdge: "80+" },
  { min: 65, color: "var(--map-4)", label: "High",      labelEdge: "65" },
  { min: 50, color: "var(--map-3)", label: "Moderate",  labelEdge: "50" },
  { min: 35, color: "var(--map-1)", label: "Low",       labelEdge: "35" },
  { min: 0,  color: "var(--map-0)", label: "Very low",  labelEdge: "<35" },
] as const;

export function mapColor(score: number | null): string {
  if (score == null) return NO_DATA_FILL;
  for (const stop of MAP_COLOR_STOPS) {
    if (score >= stop.min) return stop.color;
  }
  return MAP_COLOR_STOPS[MAP_COLOR_STOPS.length - 1].color;
}


/** Numeric ISO id for Russia in world-atlas countries-110m. */
const RUSSIA_NUMERIC_ID = 643;

/**
 * Pixel bounds to zoom/pan into for a country feature.
 *
 * Countries that cross the antimeridian (Russia, Fiji, …) make
 * `path.bounds(feature)` span nearly the full map width, so the derived
 * scale is < 1 and the viewport zooms *out*. Detect that case via
 * `d3.geoBounds` (lon1 < lon0) or a sub-1 scale, then fall back to
 * corner-projected geographic bounds on the western segment [lon0, 180]
 * (Russia-specific clamp prefers the Eurasian landmass). Always returns
 * bounds that yield a scale ≥ 1 so every country zooms in.
 */
function focusBoundsForFeature(
  feature: CountryFeature,
  path: d3.GeoPath<unknown, d3.GeoPermissibleObjects>,
  proj: d3.GeoProjection,
  W: number,
  H: number,
): [[number, number], [number, number]] {
  const pathBounds = path.bounds(feature as d3.GeoPermissibleObjects);
  const pathScale = zoomScaleForBounds(pathBounds, W, H);

  const [[lon0, lat0], [lon1, lat1]] = d3.geoBounds(feature as d3.GeoPermissibleObjects);
  const wrapsAntimeridian = lon1 < lon0;

  if (!wrapsAntimeridian && pathScale >= 1.05 && Number.isFinite(pathScale)) {
    return pathBounds;
  }

  // Western (or Russia-clamped) geographic box → project corners (avoids
  // spherical-edge path.bounds blowing up on wide rectangles).
  let west = lon0;
  let east = wrapsAntimeridian ? 180 : lon1;
  let south = lat0;
  let north = lat1;

  if (Number(feature.id) === RUSSIA_NUMERIC_ID) {
    // Prefer core Eurasian Russia; full [19→180] is still very wide on NE1.
    west = Math.max(lon0, 19);
    east = Math.min(east, 100);
    south = Math.max(lat0, 41);
    north = Math.min(lat1, 78);
  }

  const corners: Array<[number, number]> = [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
  ].map((c) => {
    const p = proj(c as [number, number]);
    return (p ?? [0, 0]) as [number, number];
  });
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const cornerBounds: [[number, number], [number, number]] = [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];

  // If corner fallback somehow still zooms out, keep path bounds but the
  // caller clamps scale to ≥ 1.
  const cornerScale = zoomScaleForBounds(cornerBounds, W, H);
  if (Number.isFinite(cornerScale) && cornerScale >= pathScale) {
    return cornerBounds;
  }
  return pathBounds;
}

function zoomScaleForBounds(
  bounds: [[number, number], [number, number]],
  W: number,
  H: number,
): number {
  const bW = bounds[1][0] - bounds[0][0];
  const bH = bounds[1][1] - bounds[0][1];
  if (!(bW > 0) || !(bH > 0) || !Number.isFinite(bW) || !Number.isFinite(bH)) {
    return 1;
  }
  return Math.min(5, 0.55 / Math.max(bW / W, bH / H));
}

type Size = { w: number; h: number };

/**
 * The same view after the map changes size: same zoom, same place at the centre.
 * A transform is in pixels and the projection scales with the width, so the old
 * transform would point at another place, often outside the frame.
 */
function viewAfterResize(view: d3.ZoomTransform, from: Size, to: Size): d3.ZoomTransform {
  const ratio = to.w / from.w;
  const [cx, cy] = view.invert([from.w / 2, from.h / 2]);
  return d3.zoomIdentity
    .translate(to.w / 2, to.h / 2)
    .scale(view.k)
    .translate(-(to.w / 2 + (cx - from.w / 2) * ratio), -(to.h / 2 + (cy - from.h / 2) * ratio));
}

type CountryFeature = Feature<Geometry, { name?: string }> & { id?: string | number };

// Tooltip position inside the map container. It sits on the side of the
// cursor with more room, so the container never clips it.
type Tooltip = {
  style: CSSProperties;
  country: CountryPayload;
};

type Props = {
  countries: CountryPayload[];
  // Score used to colour each country; receives the country payload so callers
  // can pick any pillar score, the overall, or a derived value.
  getScore: (country: CountryPayload) => number | null;
  selectedIso3: string | null;
  onSelect: (country: CountryPayload | null) => void;
  // Optional region label lookup so the tooltip can show a friendly region.
  regionLabel?: Record<string, string>;
  // Pillar values shown in the tooltip body. Pass [] to hide them.
  pillars?: Array<{ key: string; label: string }>;
  // Optional fill that replaces the score ramp (the outlook view). Receives
  // the url of the map's hatch pattern for fills that need it.
  getFill?: (country: CountryPayload, hatchUrl: string) => string;
  // Optional tooltip body that replaces the score rows; the name stays first.
  renderTooltip?: (country: CountryPayload) => ReactNode;
  ariaLabel?: string;
  // Called with the iso3 of every country that has a shape on the map.
  onDrawn?: (iso3s: string[]) => void;
};

export function WorldChoropleth({
  countries,
  getScore,
  selectedIso3,
  onSelect,
  regionLabel = {},
  pillars = [],
  getFill,
  renderTooltip,
  ariaLabel = "Choropleth world map of country development scores",
  onDrawn,
}: Props) {
  // Hatch for the Uncertain outlook, built from tokens; ids from useId are
  // not valid inside url(#...), so keep letters and digits only.
  const hatchId = `o-hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const hatchUrl = `url(#${hatchId})`;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gRef = useRef<SVGGElement | null>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const pathFnRef = useRef<d3.GeoPath<unknown, d3.GeoPermissibleObjects> | null>(null);

  const [features, setFeatures] = useState<CountryFeature[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [size, setSize] = useState<Size>({ w: 800, h: 520 });
  const drawnSizeRef = useRef(size);
  /** Where the current zoom animation ends; null when there is none. */
  const zoomTargetRef = useRef<d3.ZoomTransform | null>(null);
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);

  // Index countries by numeric id for fast lookup during draw + interaction.
  const byNumericId = useMemo(() => {
    const out = new Map<number, CountryPayload>();
    for (const c of countries) out.set(c.id, c);
    return out;
  }, [countries]);

  // ── Load world geometry once ───────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    fetch(WORLD_ATLAS_URL)
      .then((r) => {
        if (!r.ok) throw new Error(`World atlas HTTP ${r.status}`);
        return r.json() as Promise<Topology>;
      })
      .then((topo) => {
        if (cancelled) return;
        const collection = topo.objects.countries as GeometryCollection;
        const fc = topojson.feature(topo, collection) as unknown as {
          features: CountryFeature[];
        };
        setFeatures(fc.features);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Report which countries have a shape, so legend counts match what is drawn.
  useEffect(() => {
    if (!features || !onDrawn) return;
    const drawn = new Set<string>();
    for (const f of features) {
      const c = byNumericId.get(Number(f.id));
      if (c) drawn.add(c.iso3);
    }
    onDrawn(Array.from(drawn));
  }, [features, byNumericId, onDrawn]);

  // ── Track container size (responsive resize) ───────────────────────────────
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    function read() {
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width));
      const h = Math.max(280, Math.round(rect.height));
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    }
    read();
    const ro = new ResizeObserver(read);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // ── Draw / redraw on geometry, size or score change ────────────────────────
  useEffect(() => {
    if (!features || !svgRef.current || !gRef.current) return;
    const svg = d3.select(svgRef.current);
    const g = d3.select(gRef.current);
    const { w: W, h: H } = size;

    const proj = d3.geoNaturalEarth1().scale(W / 6).translate([W / 2, H / 2]);
    const path = d3.geoPath(proj);
    pathFnRef.current = path;

    // Zoom behaviour: scroll or pinch to zoom, drag to pan.
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 8])
      .extent([
        [0, 0],
        [W, H],
      ])
      .on("zoom", (ev) => {
        g.attr("transform", ev.transform.toString());
        svg.select("pattern").attr("patternTransform", hatchTransform(ev.transform.k));
      });
    zoomRef.current = zoom;
    svg.call(zoom);
    svg.on("dblclick.zoom", null);

    const drawnSize = drawnSizeRef.current;
    if (drawnSize !== size) {
      const view = zoomTargetRef.current ?? d3.zoomTransform(svgRef.current);
      svg.interrupt().call(zoom.transform, viewAfterResize(view, drawnSize, size));
      drawnSizeRef.current = size;
    }

    const animateTo = (target: d3.ZoomTransform, duration: number) => {
      zoomTargetRef.current = target;
      svg
        .transition()
        .duration(duration)
        .ease(d3.easeCubicInOut)
        .on("end interrupt cancel", () => {
          // A newer animation may already have set its own target.
          if (zoomTargetRef.current === target) zoomTargetRef.current = null;
        })
        .call(zoom.transform, target);
    };
    svg.on("dblclick", () => {
      animateTo(d3.zoomIdentity, 500);
      onSelect(null);
    });

    // Bind data and draw paths (replace, not enter+update: features are stable
    // but score-driven fills change frequently; cheap to redraw at ~180 paths).
    const sel = g
      .selectAll<SVGPathElement, CountryFeature>("path.country")
      .data(features, (d) => String((d as CountryFeature).id ?? ""));
    sel.exit().remove();
    const merged = sel
      .enter()
      .append("path")
      .attr("class", "country")
      .merge(sel)
      .attr("data-iso3", (d) => byNumericId.get(Number(d.id))?.iso3 ?? null)
      .attr("d", (d) => path(d as d3.GeoPermissibleObjects) ?? "")
      .style("stroke", DEFAULT_STROKE)
      .attr("stroke-width", 1)
      // Borders keep their width on screen at every zoom, also after a redraw.
      .attr("vector-effect", "non-scaling-stroke")
      .style("cursor", (d) => (byNumericId.has(Number(d.id)) ? "pointer" : "default"))
      .style("fill", (d) => {
        const c = byNumericId.get(Number(d.id));
        if (!c) return NO_DATA_FILL;
        return getFill ? getFill(c, hatchUrl) : mapColor(getScore(c));
      });

    // Highlight by fading the rest, so the selected country keeps the fill that
    // carries its score or outlook. It keeps the same white border as the rest: a
    // coloured outline covers the fill of small islands. Nothing fades when it has no shape here.
    const isSelected = (d: CountryFeature) =>
      selectedIso3 !== null && byNumericId.get(Number(d.id))?.iso3 === selectedIso3;
    const hasSelection = features.some(isSelected);
    merged
      .classed("selected", isSelected)
      .style("opacity", (d) => (hasSelection && !isSelected(d) ? FADED : 1));
    // Drawn last, so no neighbour covers part of its border.
    merged.filter(isSelected).raise();

    merged
      .on("mousemove", function (ev: MouseEvent, d) {
        const c = byNumericId.get(Number(d.id));
        if (!c) {
          setTooltip(null);
          return;
        }
        const wrap = wrapRef.current;
        if (!wrap) return;
        const rect = wrap.getBoundingClientRect();
        const x = ev.clientX - rect.left;
        const y = ev.clientY - rect.top;
        setTooltip({
          style: {
            ...(x > rect.width / 2 ? { right: rect.width - x + 14 } : { left: x + 14 }),
            ...(y > rect.height / 2 ? { bottom: rect.height - y - 8 } : { top: y - 8 }),
          },
          country: c,
        });
      })
      .on("mouseleave", () => setTooltip(null))
      .on("click", function (ev: MouseEvent, d) {
        const c = byNumericId.get(Number(d.id));
        if (!c) return;
        ev.stopPropagation();
        onSelect(c);

        // Zoom into selected country, antimeridian-safe (Russia/Fiji) so
        // every country zooms *in*, never out. Scale capped at 5x.
        const bounds = focusBoundsForFeature(d, path, proj, W, H);
        const midX = (bounds[0][0] + bounds[1][0]) / 2;
        const midY = (bounds[0][1] + bounds[1][1]) / 2;
        // Never zoom out on select (identity = 1); antimeridian fallback
        // should already be ≥ 1, this is a final safety net.
        const scale = Math.max(1.05, zoomScaleForBounds(bounds, W, H));
        const tx = W / 2 - scale * midX;
        const ty = H / 2 - scale * midY;
        animateTo(d3.zoomIdentity.translate(tx, ty).scale(scale), 600);
      });

    // Cleanup: detach zoom listeners when deps change so we don't double-bind.
    return () => {
      svg.on(".zoom", null);
      svg.on("dblclick", null);
    };
  }, [features, size, byNumericId, getScore, getFill, hatchUrl, selectedIso3, onSelect]);

  // ── Render ─────────────────────────────────────────────────────────────────
  if (loadError) {
    return (
      <div className="map-area" ref={wrapRef}>
        <div style={{ padding: 24 }}>
          <ErrorState
            message={`Could not load world map geometry: ${loadError}`}
            onRetry={() => {
              setLoadError(null);
              setFeatures(null);
              // Trigger refetch by re-running the load effect via a no-op state
              // change; cheapest way is to remount via key, so callers can do
              // that. Here we just retry inline.
              fetch(WORLD_ATLAS_URL)
                .then((r) => r.json() as Promise<Topology>)
                .then((topo) => {
                  const collection = topo.objects.countries as GeometryCollection;
                  const fc = topojson.feature(topo, collection) as unknown as {
                    features: CountryFeature[];
                  };
                  setFeatures(fc.features);
                })
                .catch((err: unknown) =>
                  setLoadError(err instanceof Error ? err.message : String(err)),
                );
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="map-area" ref={wrapRef}>
      <svg
        ref={svgRef}
        width={size.w}
        height={size.h}
        style={{ display: "block", width: "100%", height: "100%", touchAction: "none" }}
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <pattern id={hatchId} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform={hatchTransform(1)}>
            <rect width={5} height={5} style={{ fill: "var(--o-null)" }} />
            <rect width={1.6} height={5} style={{ fill: "var(--o-hatch)" }} />
          </pattern>
        </defs>
        <g ref={gRef} />
      </svg>

      {!features && (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
          <LoadingState message="Loading map…" />
        </div>
      )}

      {tooltip && (
        <div className="tip map-tip" style={tooltip.style}>
          <b>{tooltip.country.name}</b>
          {renderTooltip ? (
            renderTooltip(tooltip.country)
          ) : (
            <>
              <div className="row">
                <span>Overall</span>
                <span className="v">{displayOverall(tooltip.country) ?? "No overall score"}</span>
              </div>
              {pillars.map((p) => (
                <div key={p.key} className="row">
                  <span>{p.label}</span>
                  <span className="v">{tooltip.country.scores[p.key] ?? "\u2014"}</span>
                </div>
              ))}
              <div className="row">
                <span>Region</span>
                <span className="v">{regionLabel[tooltip.country.region] ?? tooltip.country.region}</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
