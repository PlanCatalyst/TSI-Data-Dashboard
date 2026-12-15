// Compare page outlook table: one row per indicator, one column per selected
// country, each cell an outlook chip. Scrolls sideways inside its own
// container so the page never does.
import { OutlookChip } from "../scores/OutlookChip";
import { COUNTRY_PALETTE } from "../scores/series-color";
import { DISABLED_COPY } from "../../data/contract/projections";
import type { CountryPayload, MetaPayload } from "../../data/contract/types";
import { OutlookStateNote } from "./OutlookCells";
import { outlookRecordFor, useOutlookSurface } from "./useOutlookSurface";

export function OutlookCompareTable({ meta, countries }: { meta: MetaPayload; countries: CountryPayload[] }) {
  const { status, data, retry } = useOutlookSurface();
  const { lastObservedYear, outlookYear } = meta.projections;
  const years = lastObservedYear != null && outlookYear != null ? `${lastObservedYear} to ${outlookYear}` : null;

  const pillarKeys = new Set(meta.pillars.map((p) => p.key));
  const groups = [
    ...meta.pillars.map((p) => ({ key: p.key, label: p.label, items: meta.indicators.filter((i) => i.pillar === p.key) })),
    { key: "_other", label: "Other", items: meta.indicators.filter((i) => !pillarKeys.has(i.pillar)) },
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
                    {countries.map((c) => (
                      <td key={c.iso3}>
                        <OutlookChip record={outlookRecordFor(data, meta, c.iso3, ind.key)} />
                      </td>
                    ))}
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
