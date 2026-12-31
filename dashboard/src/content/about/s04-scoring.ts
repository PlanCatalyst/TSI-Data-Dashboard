import type { SectionContent } from "./types";

export const section: SectionContent = {
  id: "scoring",
  number: 4,
  title: "How we score each indicator",
  keywords: ["formula", "benchmark", "ratio", "gap", "goal", "index", "bands", "threshold", "table", "density", "renewable", "family planning", "floor", "relative"],
  answer: [
    "Each [[indicator]] becomes a score from 0 to 100 using one of six formulas, depending on what the source measures. Four compare the value with a [[benchmark]] we set, one takes an index that is already on 0 to 100, and one sorts population density into bands.",
    "Drag the value on any curve below to see the score move.",
  ],
  detail: [
    {
      id: "family-ratio",
      heading: "Ratio to a threshold",
      body: [
        "For measures where lower is better, such as tuberculosis cases per 100,000 people. A country at the benchmark scores 75. Above the benchmark, the score is 75 times the benchmark divided by the value, so twice the benchmark scores 37.5 and four times scores about 19. Below the benchmark, the score rises evenly from 75 to 100, which is the best value on record. ((the-soft-floor|The soft floor)) explains why.",
        "Fourteen indicators use it, including child mortality, stunting, anaemia, food insecurity, poverty and the Gender Inequality, climate vulnerability and Multidimensional Poverty indexes.",
      ],
    },
    {
      id: "family-gap",
      heading: "Gap to a coverage benchmark",
      body: [
        "For coverage measures where higher is better, such as the share of people with electricity. We look at the gap, which is 100 minus coverage. A country at the benchmark scores 75. Below it, the score is 75 times the benchmark gap divided by the country's gap. Above it, the score rises evenly from 75 to 100, which is full coverage.",
        "Five indicators use it: safe water, sanitation, electricity, clean fuels and financial accounts.",
      ],
    },
    {
      id: "family-relative",
      heading: "Gain above a floor",
      body: [
        "For two measures where higher is better and the benchmark is a floor: renewable energy share, with a goal of 20%, and family planning demand satisfied, against the global average of 77.2%. A country at or below the benchmark scores 0. Above it, the score is one minus the benchmark divided by the value, scaled so the best country on record scores 100.",
        "For renewable energy the best on record is 98.3%, so a country at 40% scores about 63 and one at 30% scores about 42. For family planning the best is 96.6%, so a country at 85% scores about 46.",
        "The best value is taken across every year, not year by year, so a country's line moves only when its own value does. Family planning data comes from surveys and some years have only a handful of countries, so a yearly best would hand 100 to whoever happened to report.",
      ],
    },
    {
      id: "family-goal",
      heading: "Share of a goal",
      body: [
        "We use this once, for aid to agriculture. We first turn aid into a share of the country's national income, then compare it with a goal of 2%. Both amounts are in the dollars of the same fixed year, so inflation does not change the share. At 2% the score is 75, at 1% it is 37.5, and with no aid it is 0. Above 2% the score rises evenly to 100, which is the highest share on record, about 16%.",
      ],
    },
    {
      id: "family-index",
      heading: "Index already on 0 to 100",
      body: [
        "Five sources already publish a score from 0 to 100 where higher is better: essential health service coverage, health emergency preparedness, sustainable agriculture, government effectiveness and the macro-economic performance index. For these we use the value as it is, with no benchmark. A score of 100 is the top of the index's own scale.",
        "The macro-economic performance index has four parts: income, fragility, debt risk and non-concessional debt. We also show each part on its own 0 to 100 scale. The parts do not count toward the pillar score a second time.",
      ],
    },
    {
      id: "family-bands",
      heading: "Density bands",
      body: [
        "We sort population density into five bands: 250 or more people per square km scores 0, 100 to 249 scores 25, 75 to 99 scores 50, 25 to 74 scores 75, and below 25 scores 100. Denser means more need, and we have confirmed this direction.",
        "An earlier smooth formula pushed almost every country to the same value, so we replaced it.",
      ],
    },
    {
      id: "drift",
      heading: "Where our notes and our scoring disagree",
      body: [
        "A recent check compared our written indicator notes with the scoring itself. This table follows the scoring, because that is what produces the numbers.",
        "Renewable energy and family planning were settled on 16 October 2026: a 20% renewable share goal and the 77.2% global average for family planning, both scored as a gain above a floor.",
        "Aid to agriculture: aid and national income are both in the dollars of one fixed year. A country with no income figure within three years of that year has no score.",
      ],
    },
  ],
  dashboardLink: { label: "Open Explore", to: "/explore" },
  provenance: {
    updated: "2026-10-19",
    decisionIds: ["population-density", "renewables-benchmark", "contraception-benchmark", "aid-income-basis"],
  },
};
