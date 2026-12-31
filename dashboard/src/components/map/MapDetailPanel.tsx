import { useEffect, useMemo, useRef, useState } from "react";

import type { CountryPayload, MetaPayload, Pillar, TimeseriesPayload } from "../../data/contract/types";
import {
  basketSeries,
  computePillarTimeseries,
  computeSubdomainScores,
  trendDelta,
} from "../../data/contract/selectors";
import {
  OUTLOOK_LOAD_ERROR_COPY,
  OUTLOOK_LOAD_ERROR_TITLE,
  bandPercent,
  getOutlook,
  indicatorOutlookStatus,
} from "../../data/contract/projections";
import { useOutlooks } from "../../state/outlook-context";
import { ErrorState } from "../states/ErrorState";
import { IndicatorTrendMini, type MiniOutlook } from "./IndicatorTrendMini";
import {
  overallContext,
  pillarScoreContext,
  type PillarScoreContext,
} from "../../data/contract/score-context";
import { WHY_LINKS } from "../../content/about/links";
import { SCORE_INTERPRETATION_NOTE_SHORT } from "../../content/data-notes";
import { WhyLink } from "../scores/WhyLink";
import { OVERALL_SERIES_KEY, seriesColor } from "../scores/series-color";
import { prefersReducedMotion } from "../../hooks/useMediaQuery";
import { useReveal } from "../../hooks/useReveal";
import { DomainTrendsChart } from "./DomainTrendsChart";
import { PanelHead } from "./PanelHead";
import { ScoreRow } from "./ScoreRow";
import { SubdomainBlock } from "./SubdomainBlock";
import { Disclosure } from "../controls/Disclosure";
import { InfoPopover } from "../controls/InfoPopover";

type Props = {
  country: CountryPayload | null;
  meta: MetaPayload;
  timeseries: TimeseriesPayload;
  regionLabel: Record<string, string>;
  onClose?: () => void;
  /** When true, panel takes ~75% of the map+panel viewport (desktop). */
  expanded?: boolean;
  onToggleExpand?: () => void;
  /** Indicator picked in the map's outlook view. Its card is shown first; null in Scores view. */
  outlookIndicator?: string | null;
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
  outlookIndicator = null,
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
        materialChange: meta.projections.materialChange ?? null,
        confidence: meta.projections.confidence ?? null,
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

  // The map's outlook indicator, shown first so nothing has to scroll into view.
  const picked = outlookIndicator ? meta.indicators.find((i) => i.key === outlookIndicator) ?? null : null;
  // Start at the top for each new country or indicator. Otherwise the panel
  // keeps the last country's scroll position, with the name out of view.
  useEffect(() => {
    if (revealRef.current) revealRef.current.scrollTop = 0;
  }, [iso3, outlookIndicator, revealRef]);

  // The picked indicator's place in the breakdown. Its card above names the
  // pillar and sub-domain; pressing that path opens and shows the place below.
  const pickedPillar = meta.pillars.find((p) => p.key === picked?.pillar);
  const pickedSubdomain = meta.subdomains.find((sd) => sd.key === picked?.subdomain);
  const [shown, setShown] = useState<{ key: string; count: number } | null>(null);
  const isShown = picked !== null && shown?.key === picked.key;
  useEffect(() => {
    const panel = revealRef.current;
    const card = shown && panel?.querySelector<HTMLElement>(`.dp-breakdown [data-indicator="${shown.key}"]`);
    if (!panel || !card) return;
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    // Beside the map only the panel scrolls, so the map stays put. Stacked
    // under the map (narrow screens) the page is the only thing that scrolls.
    if (panel.scrollHeight > panel.clientHeight) {
      const head = panel.querySelector<HTMLElement>(".panel-head")?.offsetHeight ?? 0;
      // Stop at the sub-domain's heading when the card still fits below it.
      const block = card.closest<HTMLElement>(".sd-block") ?? card;
      const fits = card.getBoundingClientRect().bottom - block.getBoundingClientRect().top <= panel.clientHeight - head;
      const offset = (fits ? block : card).getBoundingClientRect().top - panel.getBoundingClientRect().top;
      panel.scrollTo?.({ top: panel.scrollTop + offset - head, behavior });
    } else {
      card.scrollIntoView?.({ block: "center", behavior });
    }
    card.focus({ preventScroll: true });
  }, [shown, revealRef]);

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

  const overall = overallContext(country, meta);
  const observedThrough = meta.years[meta.years.length - 1];
  const firstYear = meta.years[0] ?? null;
  const bandPct = bandPercent(meta.projections.bandLevel);
  const outlookYear = meta.projections.outlookYear ?? null;
  const focusPillar = openPillar ? meta.pillars.find((p) => p.key === openPillar) : undefined;

  const loadError = projectionsEnabled && outlooks.state === "error" && (
    <ErrorState title={OUTLOOK_LOAD_ERROR_TITLE} message={OUTLOOK_LOAD_ERROR_COPY} onRetry={outlooks.request} />
  );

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
        {picked && (
          <section className="dp-section dp-section--wide" aria-label="Outlook" data-reveal="1">
            <div className="sec">
              <span className="eyebrow">Outlook</span>
            </div>
            {loadError}
            <div className="dp-outlook">
              {pickedPillar && pickedSubdomain && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm dp-path"
                  title="Show in the sub-domain breakdown"
                  onClick={() => setShown((cur) => ({ key: picked.key, count: (cur?.count ?? 0) + 1 }))}
                >
                  <i className="stripe" style={{ background: seriesColor(pickedPillar.key) }} aria-hidden="true" />
                  <span>
                    {/* A pillar with one sub-domain can share its name; say it once. */}
                    {pickedPillar.label === pickedSubdomain.label
                      ? pickedPillar.label
                      : `${pickedPillar.label} / ${pickedSubdomain.label}`}
                  </span>
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                    <path d="M8 3v10M4 9l4 4 4-4" />
                  </svg>
                </button>
              )}
              <IndicatorTrendMini
                indicator={picked}
                series={timeseries[country.iso3]?.[picked.key] ?? meta.years.map(() => null)}
                years={meta.years}
                color={seriesColor(picked.pillar)}
                outlook={miniOutlooks?.[picked.key]}
                status={country.indicatorStatus?.[picked.key]}
              />
            </div>
          </section>
        )}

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

        <section className="dp-section" aria-label="Trend" data-reveal="2" data-pop-anchor>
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
              {projectionsEnabled && (
                <InfoPopover label="About these charts" title="About these charts">
                  <p>
                    This chart shows observed scores only. The indicator charts below add a forecast
                    {outlookYear != null ? ` to ${outlookYear}` : ""}.
                  </p>
                  <p>
                    The dashed line is the median forecast. The shaded band is the range where
                    {bandPct != null ? ` ${bandPct}% of` : " most"} past outcomes fell when the method was tested on
                    earlier years.
                  </p>
                  <WhyLink to={WHY_LINKS.forecastMethod} label="How we forecast" />
                </InfoPopover>
              )}
            </div>
          </div>
          <div className="trend-periods" aria-label="Chart data periods">
            <span className="trend-period">
              <span className="trend-period-line" aria-hidden="true" />
              Observed {firstYear} to {observedThrough}
            </span>
          </div>
          <div className="draw" key={country.iso3}>
          <DomainTrendsChart years={allChartYears} series={chartSeries} />
          </div>
          {!focusPillar && !showAllSeries && (
            <p className="chart-note">Open a pillar row to add it to the chart.</p>
          )}
        </section>

        <section className="dp-section dp-section--wide" aria-label="Sub-domain breakdown" data-reveal="3">
          <div className="sec">
            <span className="eyebrow">Sub-domain breakdown</span>
          </div>
          {!picked && loadError}
          <div className="dp-breakdown">
            {meta.pillars.map((p) => {
              const sds = meta.subdomains.filter((sd) => sd.pillar === p.key);
              if (sds.length === 0) return null;
              return (
                <Disclosure
                  key={isShown && p.key === picked?.pillar ? `${p.key}:${shown?.count}` : p.key}
                  defaultOpen={isShown && p.key === picked?.pillar}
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
                        defaultOpen={isShown && sd.key === picked?.subdomain}
                        pickedIndicator={picked?.key ?? null}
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
        {" "}{SCORE_INTERPRETATION_NOTE_SHORT} <WhyLink to={WHY_LINKS.latestYear} /> Generated{" "}
        {new Date(meta.generatedAt).toLocaleDateString()}.
      </div>
    </aside>
  );
}
