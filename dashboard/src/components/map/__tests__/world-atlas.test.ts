// Checks the served world atlas (public/geo/countries-110m.json): United Nations
// boundaries for Crimea, Western Sahara, Cyprus and Somalia, an id for Kosovo, and
// no other shape lost or renumbered.
import * as d3 from "d3";
import * as topojson from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { describe, expect, it } from "vitest";

import atlasText from "../../../../public/geo/countries-110m.json?raw";
import countriesText from "../../../../public/v1/countries.json?raw";
import type { CountriesPayload } from "../../../data/contract/types";

type Countries = GeometryCollection<{ name: string }>;
type Atlas = Topology<{ countries: Countries; land: GeometryCollection }>;

const atlas = JSON.parse(atlasText) as Atlas;
const shapes = topojson.feature(atlas, atlas.objects.countries).features;
const payload = JSON.parse(countriesText) as CountriesPayload;

/** Ids of every shape in world-atlas@2 that has one, and -99, which the payload uses for Kosovo. */
const SHAPE_IDS = `
  -99 004 008 010 012 024 031 032 036 040 044 050 051 056 064 068 070 072 076 084 090 096 100 104 108
  112 116 120 124 140 144 148 152 156 158 170 178 180 188 191 192 196 203 204 208 214 218 222 226
  231 232 233 238 242 246 250 260 262 266 268 270 275 276 288 300 304 320 324 328 332 340 348 352
  356 360 364 368 372 376 380 384 388 392 398 400 404 408 410 414 417 418 422 426 428 430 434 440
  442 450 454 458 466 478 484 496 498 499 504 508 512 516 524 528 540 548 554 558 562 566 578 586
  591 598 600 604 608 616 620 624 626 630 634 642 643 646 682 686 688 694 703 704 705 706 710 716
  724 728 729 732 740 748 752 756 760 762 764 768 780 784 788 792 795 800 804 807 818 826 834 840
  854 858 860 862 887 894
`;

/** Countries in the payload that world-atlas@2 has no shape for (small islands and states). */
const WITHOUT_SHAPE = `
  ABW AND ASM ATG BHR BMU BRB COM CPV CUW CYM DMA FRO FSM GIB GRD GUM HKG IMN KIR KNA LCA LIE MAC
  MAF MCO MDV MHL MLT MNP MUS NRU PLW PYF SGP SMR STP SXM SYC TCA TON TUV VCT VGB VIR WSM
`;

const words = (s: string) => s.trim().split(/\s+/);

/** Every ring of a geometry as its list of arc indexes. */
function rings(g: { type: string; arcs?: unknown; geometries?: unknown }): number[][] {
  if (g.type === "GeometryCollection") return (g.geometries as Parameters<typeof rings>[0][]).flatMap(rings);
  return g.type === "Polygon" ? (g.arcs as number[][]) : (g.arcs as number[][][]).flat();
}

/** First and last point of an arc, in the file's whole-number grid; a negative index reads the arc backwards. */
function ends(index: number): [string, string] {
  const steps = atlas.arcs[index < 0 ? ~index : index];
  const first = steps[0].join();
  const last = [d3.sum(steps, (p) => p[0]), d3.sum(steps, (p) => p[1])].join();
  return index < 0 ? [last, first] : [first, last];
}

describe("world atlas", () => {
  it.each([
    ["Simferopol", [34.1, 45.0], "Ukraine"],
    ["Kerch", [36.3, 45.25], "Ukraine"],
    ["Kherson", [33.4, 46.7], "Ukraine"],
    ["Krasnodar", [39.0, 45.0], "Russia"],
    ["Laayoune", [-13.0, 27.0], "W. Sahara"],
    ["Dakhla", [-15.5, 23.8], "W. Sahara"],
    ["Tifariti", [-10.5, 26.1], "W. Sahara"],
    ["Tan-Tan", [-11.0, 28.4], "Morocco"],
    ["Agadir", [-9, 30.2], "Morocco"],
    ["Kyrenia", [33.3, 35.3], "Cyprus"],
    ["Limassol", [33.0, 34.8], "Cyprus"],
    ["Hargeisa", [44.06, 9.56], "Somalia"],
    ["Baidoa", [43.65, 3.1], "Somalia"],
    ["Pristina", [21.1, 42.6], "Kosovo"],
  ] as [string, [number, number], string][])("draws %s inside one shape", (_, point, country) => {
    expect(shapes.filter((s) => d3.geoContains(s, point)).map((s) => s.properties.name)).toEqual([country]);
  });

  it("joins the arcs of every ring end to end", () => {
    const broken = [atlas.objects.countries, atlas.objects.land]
      .flatMap(rings)
      .filter((ring) => ring.some((arc, i) => ends(arc)[1] !== ends(ring[(i + 1) % ring.length])[0]));
    expect(broken).toEqual([]);
  });

  it("gives every shape an id, and changes none", () => {
    expect(shapes.map((s) => String(s.id)).sort()).toEqual(words(SHAPE_IDS));
  });

  it("keeps a shape for every country that had one", () => {
    const drawn = new Set(shapes.filter((s) => d3.geoArea(s) > 0).map((s) => Number(s.id)));
    expect(payload.filter((c) => !drawn.has(c.id)).map((c) => c.iso3).sort()).toEqual(words(WITHOUT_SHAPE));
  });
});
