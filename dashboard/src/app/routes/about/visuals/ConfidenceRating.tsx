import { FORECAST_VISUAL_COPY } from "../../../../content/about/s10-forecasting";
import { OutlookStateNote } from "../../../../components/tables/OutlookCells";
import { useOutlookSurface } from "../../../../components/tables/useOutlookSurface";
import {
  CONFIDENCE_LEVELS,
  CONFIDENCE_TEXT,
  OUTLOOK_TEXT,
  confidenceExample,
  expectedChange,
  formatChance,
  largestRecentChange,
  leadingChance,
  outlookClass,
  outlookConfidence,
  type ConfidenceExample,
} from "../../../../data/contract/projections";
import type { ConfidenceReason, MetaConfidence, MetaPayload } from "../../../../data/contract/types";
import { useDashboardData } from "../../../../state/dashboard-context";
import { count, percent } from "../facts";
import { Rich } from "../rich";
import { useWiki } from "../WikiContext";
import { errorText } from "./data";

/**
 * How a forecast gets its confidence level: the checks, how often each level
 * came true, and one published forecast worked through. Every number comes from
 * meta.projections.confidence or the forecast itself (docs/data-contract.md
 * section 8), so a settings change shows here with no edit.
 */

type Props = { meta: MetaPayload; rules: MetaConfidence };

const points = (n: number) => count(n, "point", "points");
const one = (v: number) => Math.round(v * 10) / 10;

/** The checks in the contract's order. `steady` is null where Steady skips the check. */
function checks(meta: MetaPayload, rules: MetaConfidence) {
  const range = `${points(rules.maxRange)} or less`;
  const rows: Array<{ id: ConfidenceReason; name: string; direction: string; steady: string | null }> = [
    {
      id: "low_chance",
      name: "Chance of the label",
      direction: `${percent(rules.minChance)} or more`,
      steady: `${percent(rules.steadyHighChance)} or more`,
    },
    {
      id: "small_gain",
      name: "Error in tests on past years",
      direction: `at least ${percent(rules.minGainVsNoChange)} smaller than a forecast of no change`,
      steady: null,
    },
    { id: "wide_range", name: `Range in ${meta.projections.outlookYear}`, direction: range, steady: range },
    {
      id: "recent_jump",
      name: `Largest change between two scores in the last ${count(rules.recentYears, "year", "years")}`,
      direction: "no larger than the forecast change",
      steady: null,
    },
  ];
  return rows;
}

function ChecksTable({ meta, rules }: Props) {
  const caption = "Checks behind each confidence level";
  return (
    <div className="wiki-tablewrap" tabIndex={0} role="region" aria-label={caption}>
      <table className="wiki-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Check</th>
            <th scope="col">Improving and Worsening</th>
            <th scope="col">Steady</th>
          </tr>
        </thead>
        <tbody>
          {checks(meta, rules).map((c) => (
            <tr key={c.id}>
              <th scope="row">{c.name}</th>
              <td>{c.direction}</td>
              <td>{c.steady ?? "not checked"}</td>
            </tr>
          ))}
        </tbody>
        <tbody>
          <tr>
            <th scope="row">High</th>
            <td>misses no check</td>
            <td>misses no check</td>
          </tr>
          <tr>
            <th scope="row">Medium</th>
            <td>misses one check</td>
            <td>misses only the chance, which is still {percent(rules.minChance)} or more</td>
          </tr>
          <tr>
            <th scope="row">Low</th>
            <td>misses two checks or more</td>
            <td>every other Steady label</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function CameTrueTable({ rules }: { rules: MetaConfidence }) {
  const caption = "How often each level came true";
  const { all, direction, steady } = rules.cameTrue;
  return (
    <div className="wiki-tablewrap" tabIndex={0} role="region" aria-label={caption}>
      <table className="wiki-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Confidence</th>
            <th scope="col">All labels</th>
            <th scope="col">Improving and Worsening</th>
            <th scope="col">Steady</th>
          </tr>
        </thead>
        <tbody>
          {CONFIDENCE_LEVELS.map((level) => (
            <tr key={level}>
              <th scope="row">{CONFIDENCE_TEXT[level]}</th>
              {[all, direction, steady].map((group, i) => {
                const { share, checks: tested } = group[level];
                return <td key={i}>{share === null ? "not tested" : `${percent(share)} of ${tested.toLocaleString("en-CA")}`}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ExampleTable({ meta, rules, example }: Props & { example: ConfidenceExample }) {
  const { timeseries } = useDashboardData();
  const { country, indicator, record } = example;
  const missed = record.confidenceReasons ?? [];
  const last = record.value!.length - 1;
  const recent = largestRecentChange(
    timeseries[country.iso3]?.[indicator.key] ?? [],
    meta.years,
    record.lastYear!,
    rules.recentYears,
  );
  const found: Record<ConfidenceReason, string> = {
    low_chance: formatChance(leadingChance(record)!.chance),
    small_gain: errorText(meta.projections.indicators?.[indicator.key]?.errorVsNoChange ?? null),
    wide_range: points(one(record.hi![last] - record.lo![last])),
    recent_jump: `${points(recent)}, forecast change ${points(Math.abs(expectedChange(record)!))}`,
  };
  const rows = checks(meta, rules);
  const caption = `Example: ${country.name}, ${indicator.label}, ${OUTLOOK_TEXT[outlookClass(record)]}`;
  return (
    <>
      <div className="wiki-tablewrap" tabIndex={0} role="region" aria-label={caption}>
        <table className="wiki-table">
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Check</th>
              <th scope="col">This forecast</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <th scope="row">{c.name}</th>
                <td>{found[c.id]}</td>
                <td>{missed.includes(c.id) ? "Missed" : "Passed"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small">
        It misses {missed.length} of {rows.length} checks, so its confidence is {CONFIDENCE_TEXT[outlookConfidence(record)!]}.
      </p>
    </>
  );
}

function Example({ meta, rules }: Props) {
  const { countries } = useDashboardData();
  const { status, data, retry } = useOutlookSurface();
  const { facts } = useWiki();
  if (status !== "ready") return <OutlookStateNote status={status} onRetry={retry} />;
  const example = confidenceExample(data, meta, countries);
  if (!example) return null;
  return (
    <>
      <p className="wiki-viz-lead">
        <Rich text={FORECAST_VISUAL_COPY.exampleLead} facts={facts} />
      </p>
      <ExampleTable meta={meta} rules={rules} example={example} />
    </>
  );
}

export function ConfidenceRating({ meta, rules }: Props) {
  const { facts } = useWiki();
  return (
    <div className="wiki-viz">
      <p className="wiki-viz-lead">
        <Rich text={FORECAST_VISUAL_COPY.confidenceLead} facts={facts} />
      </p>
      <ChecksTable meta={meta} rules={rules} />
      <p className="wiki-viz-lead">
        <Rich text={FORECAST_VISUAL_COPY.cameTrueLead} facts={facts} />
      </p>
      <CameTrueTable rules={rules} />
      <Example meta={meta} rules={rules} />
    </div>
  );
}
