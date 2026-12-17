import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { useDashboardData } from "../../state/dashboard-context";
import { useOutlooks } from "../../state/outlook-context";
import { useOutlookIndicator } from "../../state/outlook-session";
import { MapDetailPanel } from "../../components/map/MapDetailPanel";
import { MAP_COLOR_STOPS, WorldChoropleth } from "../../components/map/WorldChoropleth";
import { OutlookLegend } from "../../components/map/OutlookLegend";
import { OutlookMapTable, OutlookTooltipRows } from "../../components/map/OutlookDetails";
import { outlookFill } from "../../components/map/outlook-map";
import { Segmented } from "../../components/controls/Segmented";
import { displayOverall, getCountryByIso3 } from "../../data/contract/selectors";
import {
  DISABLED_COPY,
  defaultOutlookIndicator,
  getOutlook,
  forecastIndicators,
  indicatorOutlookStatus,
  outlookClass,
  outlookLegendCounts,
  outlooksAvailable,
} from "../../data/contract/projections";
import type { CountryPayload } from "../../data/contract/types";
import { SCORE_INTERPRETATION_NOTE_SHORT } from "../../content/data-notes";
import { WhyLink } from "../../components/scores/WhyLink";

type MapView = "scores" | "outlook";

export function MapPage() {
  const { meta, countries, timeseries } = useDashboardData();
  const outlooks = useOutlooks();
  const [sessionPick, setSessionPick] = useOutlookIndicator();
  // #/map?country=BRA opens that country's panel. The About page links here.
  const [params] = useSearchParams();
  const requested = params.get("country")?.toUpperCase() ?? null;
  const requestedValid = requested !== null && countries.some((c) => c.iso3 === requested);
  const [selectedIso3, setSelectedIso3] = useState<string | null>(requestedValid ? requested : null);
  useEffect(() => {
    if (requestedValid) setSelectedIso3(requested);
  }, [requested, requestedValid]);
  // Expand widens the detail panel to 75%; collapse restores the default
  // width (the panel stays visible, this is not dismiss). The expanded
  // state only has meaning while a country is selected, so it is derived
  // below and reset on close (requirements v2, bug B1).
  const [wantExpanded, setWantExpanded] = useState(false);
  const panelExpanded = wantExpanded && selectedIso3 !== null;

  // Scores or Outlook. The map, its zoom and the selection live outside this
  // switch, so changing view only changes fills, legend and tooltip.
  const [view, setView] = useState<MapView>("scores");
  // Indicator the panel opens at, set when a country is clicked in Outlook.
  const [focusIndicator, setFocusIndicator] = useState<string | null>(null);
  const [drawnIso3, setDrawnIso3] = useState<string[]>([]);

  const enabled = meta ? outlooksAvailable(meta) : false;
  const inOutlook = view === "outlook" && enabled;
  const indicatorKey = meta ? defaultOutlookIndicator(meta, sessionPick) : null;
  const indicator = meta?.indicators.find((i) => i.key === indicatorKey) ?? null;
  const heldBack = meta && indicatorKey ? indicatorOutlookStatus(meta, indicatorKey) === "held_back" : false;
  const ready = outlooks.state === "ready";
  const data = ready && !heldBack ? outlooks.data : null;

  const closePanel = () => {
    setSelectedIso3(null);
    setWantExpanded(false);
    setFocusIndicator(null);
  };

  // Hooks before any early return.
  const regionLabel = useMemo<Record<string, string>>(
    () => (meta ? Object.fromEntries(meta.regions.map((r) => [r.code, r.label])) : {}),
    [meta],
  );

  // Fixed colouring scheme: the mock's default "Overall index". A country
  // missing a core pillar has a null overall and stays in the no-data colour.
  const getScore = displayOverall;

  const recordFor = useCallback(
    (iso3: string) => (indicatorKey ? getOutlook(data, iso3, indicatorKey) : null),
    [data, indicatorKey],
  );

  // Outlook fill. Before the file is ready (or for a held-back indicator)
  // every country takes the null fill.
  const getFill = useMemo(
    () =>
      inOutlook
        ? (c: CountryPayload, hatchUrl: string) => outlookFill(outlookClass(recordFor(c.iso3)), hatchUrl)
        : undefined,
    [inOutlook, recordFor],
  );

  const renderTooltip = useMemo(
    () =>
      inOutlook
        ? (c: CountryPayload) => (
            <OutlookTooltipRows
              record={recordFor(c.iso3)}
              heldBack={heldBack}
              loaded={ready}
              bandLevel={meta?.projections.bandLevel ?? null}
            />
          )
        : undefined,
    [inOutlook, recordFor, heldBack, ready, meta],
  );

  const counts = useMemo(
    () => outlookLegendCounts(data, indicatorKey ?? "", drawnIso3),
    [data, indicatorKey, drawnIso3],
  );

  if (!meta) return null;

  const pickable = forecastIndicators(meta);
  const selectedCountry = selectedIso3 ? getCountryByIso3(countries, selectedIso3) ?? null : null;
  const drawnCountries = countries.filter((c) => drawnIso3.includes(c.iso3));

  const changeView = (v: MapView) => {
    setView(v);
    if (v === "outlook") outlooks.request();
  };

  const onSelect = (c: CountryPayload | null) => {
    if (!c) {
      closePanel();
      return;
    }
    setSelectedIso3(c.iso3);
    // Scroll the panel to the indicator only when this country has a forecast
    // to show there. Without one the click selects the country, as in Scores.
    const hasForecast = inOutlook && outlookClass(recordFor(c.iso3)) !== "none";
    setFocusIndicator(hasForecast ? indicatorKey : null);
  };

  return (
    <section className="map-section">
      <div className="map-toolbar">
        <Segmented<MapView>
          label="Map view"
          value={inOutlook ? "outlook" : "scores"}
          onChange={changeView}
          options={[
            { value: "scores", label: "Scores" },
            { value: "outlook", label: "Outlook", disabled: !enabled },
          ]}
        />
        <label className="field">
          <span className="small">Indicator</span>
          <select
            value={indicatorKey ?? ""}
            disabled={!inOutlook}
            onChange={(e) => setSessionPick(e.target.value)}
          >
            {/* Only indicators with a published forecast: one without shows an empty map. */}
            {meta.pillars.map((p) => {
              const inds = pickable.filter((i) => i.pillar === p.key);
              if (inds.length === 0) return null;
              return (
                <optgroup key={p.key} label={p.label}>
                  {inds.map((i) => (
                    <option key={i.key} value={i.key}>{i.label}</option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </label>
        {!enabled && <p className="small map-toolbar-note">{DISABLED_COPY}.</p>}
      </div>

      <div className={`map-layout${panelExpanded ? " panel-expanded" : ""}`}>
        <div className="map-area-wrap">
          <WorldChoropleth
            countries={countries}
            getScore={getScore}
            getFill={getFill}
            renderTooltip={renderTooltip}
            onDrawn={setDrawnIso3}
            ariaLabel={
              inOutlook && indicator
                ? `World map of the outlook for ${indicator.label}`
                : "Choropleth world map of country development scores"
            }
            selectedIso3={selectedIso3}
            onSelect={onSelect}
            regionLabel={regionLabel}
            pillars={meta.pillars}
          />

          {inOutlook ? (
            <OutlookLegend
              meta={meta}
              indicator={indicator}
              heldBack={heldBack}
              state={outlooks.state}
              counts={counts}
              onRetry={outlooks.request}
            />
          ) : (
            /* Legend: design system .legend, anchored inside the map area. */
            <div className="legend map-legend" aria-label="Map legend">
              <span className="eyebrow">Overall index</span>
              <div className="legend-ramp">
                {MAP_COLOR_STOPS.map((s) => (
                  <div key={s.label} className="row">
                    <i style={{ background: s.color }} aria-hidden="true" />
                    <span>{s.label}</span>
                    <span className="small">{s.labelEdge}</span>
                  </div>
                ))}
                <div className="row">
                  <i style={{ background: "var(--map-null)" }} aria-hidden="true" />
                  <span>No data</span>
                  <span />
                </div>
              </div>
              <p className="small legend-help">Click a country to explore. Double-click to reset.</p>
              <p className="small legend-note">
                {SCORE_INTERPRETATION_NOTE_SHORT} <WhyLink to="flat-at-100" />
              </p>
            </div>
          )}
        </div>

        <MapDetailPanel
          country={selectedCountry}
          meta={meta}
          timeseries={timeseries}
          regionLabel={regionLabel}
          onClose={closePanel}
          expanded={panelExpanded}
          onToggleExpand={() => setWantExpanded((v) => !v)}
          focusIndicator={focusIndicator}
        />
      </div>

      {inOutlook && (ready || heldBack) && indicator && (
        <div className="map-outlook-table">
          <OutlookMapTable
            meta={meta}
            indicatorLabel={indicator.label}
            countries={drawnCountries}
            recordFor={recordFor}
            heldBack={heldBack}
          />
        </div>
      )}
    </section>
  );
}
