import { useEffect, useMemo, useRef, useState } from "react";

import type { CountryPayload, MetaPayload, Pillar, TimeseriesPayload } from "../../data/contract/types";
import {
  basketSeries,
  computePillarTimeseries,
  computeSubdomainScores,
  trendDelta,
} from "../../data/contract/selectors";
import {
  ABOUT_FORECASTING_ANCHOR,
  OUTLOOK_LOAD_ERROR_COPY,
  OUTLOOK_LOAD_ERROR_TITLE,
  getOutlook,
  indicatorOutlookStatus,
} from "../../data/contract/projections";
import { useOutlooks } from "../../state/outlook-context";
import { prefersReducedMotion } from "../../hooks/useMediaQuery";
import { ErrorState } from "../states/ErrorState";
import { bandPercent, type MiniOutlook } from "./IndicatorTrendMini";
import {
  overallContext,
  pillarScoreContext,
  type PillarScoreContext,
} from "../../data/contract/score-context";
import { SCORE_INTERPRETATION_NOTE_SHORT } from "../../content/data-notes";
import { WhyLink } from "../scores/WhyLink";
import { OVERALL_SERIES_KEY, seriesColor } from "../scores/series-color";
import { useReveal } from "../../hooks/useReveal";
import { DomainTrendsChart } from "./DomainTrendsChart";
import { PanelHead } from "./PanelHead";
import { ScoreRow } from "./ScoreRow";
import { SubdomainBlock } from "./SubdomainBlock";
import { Disclosure } from "../controls/Disclosure";

type Props = {
  country: CountryPayload | null;
  meta: MetaPayload;
  timeseries: TimeseriesPayload;
  regionLabel: Record<string, string>;
  onClose?: () => void;
  /** When true, panel takes ~75% of the map+panel viewport (desktop). */
  expanded?: boolean;
  onToggleExpand?: () => void;
  /**
   * Indicator to open and scroll to, set when the panel is opened from the
   * map's outlook view. Its pillar and sub-domain open on arrival.
   */
  focusIndicator?: string | null;
};

// Synthetic series head for the overall line. Not a contract pillar; the
// chart only needs key, label and colour.
const OVERALL_PILLAR: Pillar = {
  key: OVERALL_SERIES_KEY,
  label: "Overall index",
  color: seriesColor(OVERALL_SERIES_KEY),
  repIndicator: "",
};

export function MapDetailPanel({
  country,
  meta,
  timeseries,
  regionLabel,
  onClose,
  expanded = false,
  onToggleExpand,
  focusIndicator = null,
}: Props) {
  const projectionsEnabled = Boolean(meta.projections.enabled);
  const outlooks = useOutlooks();
  const allChartYears = meta.years;

  // Ask for projections.json when a country opens. request() is a no-op once
  // loaded or while loading; a failed load is retried from the error state.
  const requestRef = useRef(outlooks.request);
  requestRef.current = outlooks.request;
  const iso3 = country?.iso3 ?? null;
  useEffect(() => {
    if (iso3 && projectionsEnabled) requestRef.current();
  }, [iso3, projectionsEnabled]);

  // Which pillar row is open. One at a time; the chart follows it (REQ2.3).
  const [openPillar, setOpenPillar] = useState<string | null>(null);
  const [showAllSeries, setShowAllSeries] = useState(false);
  // Re-reveals head, rows, chart, breakdown in that order on each new country.
  const revealRef = useReveal<HTMLElement>(country?.iso3 ?? null);

  // Hooks must run unconditionally; pass `country` through but guard inside.
  const pillarTimeseries = useMemo<Record<string, Array<number | null>>>(
    () => (country ? computePillarTimeseries(country, timeseries, meta) : {}),
    [country, timeseries, meta],
  );
  const pillarContexts = useMemo<Record<string, PillarScoreContext>>(
    () =>
      country
        ? Object.fromEntries(
            meta.pillars.map((p) => [p.key, pillarScoreContext(country, p.key, timeseries, meta)]),
          )
        : {},
    [country, timeseries, meta],
  );
  const subdomainScores = useMemo<Record<string, number | null>>(
    () => (country ? computeSubdomainScores(country, timeseries, meta) : {}),
    [country, timeseries, meta],
  );

  const miniOutlooks = useMemo<Record<string, MiniOutlook> | undefined>(() => {
    if (!country || !projectionsEnabled) return undefined;
    const data = outlooks.state === "ready" ? outlooks.data : null;
    const out: Record<string, MiniOutlook> = {};
    for (const ind of meta.indicators) {
      const status = indicatorOutlookStatus(meta, ind.key);
      if (status === "disabled") continue;
      out[ind.key] = {
        status,
        record: getOutlook(data, country.iso3, ind.key),
        outlookYear: meta.projections.outlookYear ?? null,
        bandLevel: meta.projections.bandLevel ?? null,
      };
    }
    return out;
  }, [country, meta, projectionsEnabled, outlooks.state, outlooks.data]);

  // Per-pillar historical means on meta.years. No forecast band: see DomainTrendsChart.
  const pillarSeries = useMemo(
    () =>
      meta.pillars.map((p) => ({
        pillar: { ...p, color: seriesColor(p.key) },
        data: pillarTimeseries[p.key] ?? meta.years.map(() => null),
      })),
    [meta, pillarTimeseries],
  );

  // Overall line: basket mean over the pillar series (DQ-03), so a year is
  // drawn only when the pillar basket is substantially complete. Null
  // otherwise; never a mean over a different set of pillars.
  const overallSeries = useMemo(() => {
    const data = basketSeries(pillarSeries.map((s) => s.data), allChartYears.length);
    return { pillar: OVERALL_PILLAR, data };
  }, [pillarSeries, allChartYears]);

  const chartSeries = useMemo(() => {
    if (showAllSeries) return [...pillarSeries, overallSeries];
    const focus = openPillar ? pillarSeries.find((s) => s.pillar.key === openPillar) : undefined;
    return focus ? [focus, overallSeries] : [overallSeries];
  }, [showAllSeries, openPillar, pillarSeries, overallSeries]);

  // Opened from the map's outlook view: open the indicator's pillar and
  // sub-domain, then bring its chart into view. Beside the map the panel has
  // its own scroll, so only the panel moves and the map toolbar stays on
  // screen. Stacked under the map (narrow screens) the page scrolls instead.
  const focus = focusIndicator ? meta.indicators.find((i) => i.key === focusIndicator) ?? null : null;
  const focusKey = focus && iso3 ? `${iso3}:${focus.key}` : "";
  useEffect(() => {
    if (!focusKey) return;
    const panel = revealRef.current;
    const el = panel?.querySelector(`[data-indicator="${focus?.key}"]`);
    if (!panel || !el) return;
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    if (panel.scrollHeight > panel.clientHeight) {
      // Layout offsets, not client rects: the reveal animation moves rows by
      // --travel while it plays, and the target is where the row settles.
      const pageTop = (n: HTMLElement | null) => {
        let y = 0;
        for (; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
        return y;
      };
      panel.scrollTo?.({ top: pageTop(el as HTMLElement) - pageTop(panel), behavior });
    } else {
      el.scrollIntoView?.({ block: "start", behavior });
    }
    // focusKey changes exactly when the country or the focus indicator does.
  }, [focusKey]);

  const panelClass = expanded ? "detail-panel is-expanded" : "detail-panel";

  if (!country) {
    return (
      <aside className={panelClass} aria-label="Country detail">
        <div className="dp-empty">
          <div className="state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.25} aria-hidden="true">
              <circle cx={12} cy={12} r={10} />
              <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            <p>Select a country on the map to see its scores and trends.</p>
          </div>
        </div>
      </aside>
    );
  }

  const overall = overallContext(country);
  const observedThrough = meta.years[meta.years.length - 1];
  const firstYear = meta.years[0] ?? null;
  const bandPct = bandPercent(meta.projections.bandLevel);
  const outlookYear = meta.projections.outlookYear ?? null;
  const focusPillar = openPillar ? meta.pillars.find((p) => p.key === openPillar) : undefined;

  return (
    <aside ref={revealRef} className={panelClass} aria-label={`${country.name} detail`}>
      <PanelHead
        eyebrow={regionLabel[country.region] ?? country.region}
        title={country.name}
        overall={overall}
        expanded={expanded}
        onToggleExpand={onToggleExpand}
        onClose={onClose}
      />

      <div className="panel-body">
        <section className="dp-section" aria-label="Pillar scores" data-reveal="1">
          <div className="score-rows">
            {meta.pillars.map((p) => (
              <ScoreRow
                key={p.key}
                pillar={p}
                ctx={pillarContexts[p.key]}
                delta={trendDelta(pillarTimeseries[p.key] ?? [])}
                firstYear={firstYear}
                expanded={openPillar === p.key}
                onToggle={() => setOpenPillar((cur) => (cur === p.key ? null : p.key))}
              />
            ))}
          </div>
        </section>

        <section className="dp-section" aria-label="Trend" data-reveal="2">
          <div className="sec">
            <span className="eyebrow">
              Trend{focusPillar ? `: ${focusPillar.label}` : ""}
            </span>
            <div className="dp-section-actions">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                aria-pressed={showAllSeries}
                onClick={() => setShowAllSeries((v) => !v)}
              >
                {showAllSeries ? "Focus" : "All pillars"}
              </button>
            </div>
          </div>
          <div className="trend-periods" aria-label="Chart data periods">
            <span className="trend-period">
              <span className="trend-period-line" aria-hidden="true" />
              Observed {firstYear} to {observedThrough}
            </span>
          </div>
          {projectionsEnabled && (
            <p className="projection-explainer">
              This chart shows observed scores. On each indicator chart below, the dashed line is the median
              forecast{outlookYear != null ? ` to ${outlookYear}` : ""} and the shaded band is the range where
              {bandPct != null ? ` ${bandPct}% of` : " most"} past outcomes fell when the method was tested on
              earlier years.{" "}
              <WhyLink to={ABOUT_FORECASTING_ANCHOR} label="How we forecast" />
            </p>
          )}
          <div className="draw" key={country.iso3}>
          <DomainTrendsChart years={allChartYears} series={chartSeries} />
          </div>
          {!focusPillar && !showAllSeries && (
            <p className="chart-note">Open a pillar row to add it to the chart.</p>
          )}
        </section>

        <section className="dp-section dp-section--breakdown" aria-label="Sub-domain breakdown" data-reveal="3">
          <div className="sec">
            <span className="eyebrow">Sub-domain breakdown</span>
          </div>
          {projectionsEnabled && outlooks.state === "error" && (
            <ErrorState title={OUTLOOK_LOAD_ERROR_TITLE} message={OUTLOOK_LOAD_ERROR_COPY} onRetry={outlooks.request} />
          )}
          <div className="dp-breakdown">
            {meta.pillars.map((p) => {
              const sds = meta.subdomains.filter((sd) => sd.pillar === p.key);
              if (sds.length === 0) return null;
              return (
                <Disclosure
                  key={`${p.key}:${focusKey}`}
                  defaultOpen={focus?.pillar === p.key}
                  as="div"
                  title={
                    <>
                      <i className="stripe" style={{ background: seriesColor(p.key) }} aria-hidden="true" />
                      {p.label}
                      <span className="small">{sds.length} sub-domain{sds.length === 1 ? "" : "s"}</span>
                    </>
                  }
                >
                  <div className="sd-list">
                    {sds.map((sd) => (
                      <SubdomainBlock
                        key={sd.key}
                        defaultOpen={focus?.subdomain === sd.key}
                        subdomain={sd}
                        pillar={{ ...p, color: seriesColor(p.key) }}
                        score={subdomainScores[sd.key] ?? null}
                        indicators={meta.indicators}
                        timeseries={timeseries}
                        iso3={country.iso3}
                        years={meta.years}
                        outlooks={miniOutlooks}
                        indicatorStatus={country.indicatorStatus}
                      />
                    ))}
                  </div>
                </Disclosure>
              );
            })}
          </div>
        </section>
      </div>

      <div className="src-note" data-reveal="4">
        Sources: {Array.from(new Set(meta.indicators.map((i) => i.source))).join(", ")}.
        {" "}{SCORE_INTERPRETATION_NOTE_SHORT} <WhyLink to="flat-at-100" /> Generated{" "}
        {new Date(meta.generatedAt).toLocaleDateString()}.
      </div>
    </aside>
  );
}
