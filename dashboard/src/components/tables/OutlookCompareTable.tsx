// Compare page outlook table: one row per indicator with a published forecast
// (held-back indicators would be a row of "Not forecast"), one column per
// selected country, each cell an outlook chip. Scrolls sideways inside its own
// container so the page never does.
import { ConfidenceTag } from "../scores/ConfidenceTag";
import { OutlookChip } from "../scores/OutlookChip";
import { COUNTRY_PALETTE } from "../scores/series-color";
import { DISABLED_COPY, forecastIndicators, getOutlook } from "../../data/contract/projections";
import { WHY_LINKS } from "../../content/about/links";
import { WhyLink } from "../scores/WhyLink";
import type { CountryPayload, MetaPayload } from "../../data/contract/types";
import { OutlookStateNote } from "./OutlookCells";
import { useOutlookSurface } from "./useOutlookSurface";

export function OutlookCompareTable({ meta, countries }: { meta: MetaPayload; countries: CountryPayload[] }) {
  const { status, data, retry } = useOutlookSurface();
  const { lastObservedYear, outlookYear } = meta.projections;
  const years = lastObservedYear != null && outlookYear != null ? `${lastObservedYear} to ${outlookYear}` : null;

  const rows = forecastIndicators(meta);
  const notForecast = meta.indicators.length - rows.length;
  const pillarKeys = new Set(meta.pillars.map((p) => p.key));
  const groups = [
    ...meta.pillars.map((p) => ({ key: p.key, label: p.label, items: rows.filter((i) => i.pillar === p.key) })),
    { key: "_other", label: "Other", items: rows.filter((i) => !pillarKeys.has(i.pillar)) },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="outlook-cmp">
      <div className="outlook-cmp-title">{years ? `Outlook, ${years}` : "Outlook"}</div>
      {status === "disabled" && <p className="small">{DISABLED_COPY}</p>}
      <OutlookStateNote status={status} onRetry={retry} />
      {status === "ready" && (
        <div className="outlook-scroll">
          <table className="outlook-table" aria-label={years ? `Indicator outlook, ${years}` : "Indicator outlook"}>
            <thead>
              <tr>
                <th scope="col">Indicator</th>
                {countries.map((c, i) => (
                  <th key={c.iso3} scope="col">
                    <span
                      className="outlook-dot"
                      aria-hidden="true"
                      style={{ background: COUNTRY_PALETTE[i % COUNTRY_PALETTE.length] }}
                    />
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => [
                <tr key={`${g.key}-group`} className="outlook-group">
                  <td colSpan={countries.length + 1}>{g.label}</td>
                </tr>,
                ...g.items.map((ind) => (
                  <tr key={ind.key}>
                    <th scope="row">{ind.label}</th>
                    {countries.map((c) => {
                      const record = getOutlook(data, c.iso3, ind.key);
                      return (
                        <td key={c.iso3}>
                          <OutlookChip record={record} />
                          <ConfidenceTag record={record} rules={meta.projections.confidence} />
                        </td>
                      );
                    })}
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      )}
      {status === "ready" && notForecast > 0 && (
        <p className="small outlook-note-text outlook-cmp-note">
          {notForecast === 1 ? "1 indicator is" : `${notForecast} indicators are`} not forecast in this release.{" "}
          <WhyLink to={WHY_LINKS.forecastTest} label="How we test forecasts" />
        </p>
      )}
    </div>
  );
}
