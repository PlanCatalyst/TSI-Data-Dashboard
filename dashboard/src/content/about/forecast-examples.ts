/**
 * Synthetic score series for the forecasting explainer ("How we forecast").
 * They are made up to show how the model behaves, belong to no country, and
 * the explainer labels them as illustrative. The last value sits at the
 * release's latest data year, so the years shown follow meta.projections.
 *
 * momentum: the starting position of the slider, close to what a fit of this
 * series gives. widening: an example calibration factor; the real factor is
 * fitted per indicator and horizon at each update and is not published.
 */
export type ForecastExample = {
  id: string;
  name: string;
  values: number[];
  momentum: number;
  widening: number;
};

export const FORECAST_EXAMPLES: ForecastExample[] = [
  {
    id: "rising",
    name: "Rising, slowing down",
    values: [38.0, 40.1, 41.9, 43.2, 45.0, 46.1, 47.6, 48.4, 49.7, 50.3, 51.4, 51.9, 52.8, 53.2],
    momentum: 0.4,
    widening: 1.25,
  },
  {
    id: "falling",
    name: "Falling",
    values: [71.0, 70.2, 69.8, 68.5, 67.9, 66.4, 65.8, 64.1, 63.5, 61.9, 61.0, 59.6, 58.3, 57.1],
    momentum: 0.3,
    widening: 1.25,
  },
  {
    id: "noisy",
    name: "No clear direction",
    values: [55.0, 58.2, 54.1, 57.5, 53.0, 56.8, 55.2, 59.0, 54.6, 57.9, 53.8, 56.5, 55.9, 54.2],
    momentum: -0.5,
    widening: 1.25,
  },
];

/** Slider range for the momentum. */
export const MOMENTUM_RANGE = { min: -0.8, max: 0.95, step: 0.05 } as const;
