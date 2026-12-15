/**
 * The forecasting explainer's arithmetic: an ARIMA(1,1,0) forecast with no
 * constant, written out so the reader can move the momentum and see the
 * result. The pipeline fits the same model with statsmodels; this copy only
 * draws illustrative series in the About section.
 */

export type OutlookPath = {
  /** Median for each year ahead, 1 to horizon. */
  median: number[];
  /** Standard deviation of the forecast for each year ahead, before widening. */
  sd: number[];
};

/**
 * Forecast `horizon` years past the last value. Each year's change is
 * `momentum` times the previous year's change; the spread comes from the
 * residuals of that rule over the series' own history.
 */
export function momentumForecast(values: number[], momentum: number, horizon: number): OutlookPath {
  const d = values.slice(1).map((v, i) => v - values[i]);
  const resid = d.slice(1).map((x, i) => x - momentum * d[i]);
  const sigma = Math.sqrt(resid.reduce((a, e) => a + e * e, 0) / Math.max(1, resid.length));

  const median: number[] = [];
  const sd: number[] = [];
  let level = values[values.length - 1];
  let change = d[d.length - 1] ?? 0;
  let cum = 0; // running sum of momentum^0..momentum^j
  let variance = 0;
  for (let h = 1; h <= horizon; h++) {
    change *= momentum;
    level += change;
    median.push(level);
    cum = cum * momentum + 1;
    variance += cum * cum;
    sd.push(sigma * Math.sqrt(variance));
  }
  return { median, sd };
}

/** Standard normal cumulative distribution (Abramowitz and Stegun 7.1.26, error under 1e-7). */
export function normalCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(x * x) / 2);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/** Standard normal quantile by bisection on normalCdf; accurate to 1e-6 for p in (0, 1). */
export function normalQuantile(p: number): number {
  let lo = -10;
  let hi = 10;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (normalCdf(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Half-width multiplier for a central band at `level`, e.g. 0.8 to about 1.2816. */
export function bandZ(level: number): number {
  return normalQuantile(0.5 + level / 2);
}

export type Chances = { better: number; steady: number; worse: number };

/** Chance of ending at least `material` above, below, or within that distance of `latest`. */
export function chances(latest: number, median: number, sd: number, material: number): Chances {
  if (sd <= 0) {
    const diff = median - latest;
    return { better: diff >= material ? 1 : 0, worse: diff <= -material ? 1 : 0, steady: Math.abs(diff) < material ? 1 : 0 };
  }
  const better = 1 - normalCdf((latest + material - median) / sd);
  const worse = normalCdf((latest - material - median) / sd);
  return { better, worse, steady: Math.max(0, 1 - better - worse) };
}

/** The label rule from the contract: an outcome at or above the threshold, else uncertain. */
export function labelFor(p: Chances, threshold: number): "improving" | "steady" | "worsening" | "uncertain" {
  if (p.better >= threshold) return "improving";
  if (p.steady >= threshold) return "steady";
  if (p.worse >= threshold) return "worsening";
  return "uncertain";
}
