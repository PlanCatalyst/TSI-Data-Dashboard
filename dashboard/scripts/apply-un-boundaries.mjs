// Redraws two boundaries of the world atlas to follow the United Nations:
// Crimea as part of Ukraine, and Western Sahara as one territory up to 27°40' N.
//
// The atlas is TopoJSON: neighbours share border lines ("arcs"), and a ring is a
// list of arc indexes, where ~i means arc i read backwards. The script moves
// arcs between rings, so neighbours still meet with no gap and no overlap.
//
// Input: an unedited world-atlas@2 countries-110m.json. Output: the served file.
//   curl -o atlas.json https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json
//   node scripts/apply-un-boundaries.mjs atlas.json
// Then run npm test: src/components/map/__tests__/world-atlas.test.ts checks the result.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { geoContains } from "d3";
import { feature } from "topojson-client";

const OUTPUT = fileURLToPath(new URL("../public/geo/countries-110m.json", import.meta.url));
const SIMFEROPOL = [34.1, 45.0];
const WESTERN_SAHARA_NORTH = 27 + 40 / 60;

const [input] = process.argv.slice(2);
if (!input) throw new Error("usage: node scripts/apply-un-boundaries.mjs <world-atlas countries-110m.json>");
const atlas = JSON.parse(readFileSync(input, "utf8"));

const country = (name) => atlas.objects.countries.geometries.find((g) => g.properties.name === name);

/** The ring rotated to start just after its arc `arc`, without that arc. */
function ringAfter(ring, arc) {
  const i = ring.indexOf(arc);
  return [...ring.slice(i + 1), ...ring.slice(0, i)];
}

/** The arc of `ring` that `neighbour` reads backwards: their shared border. */
function sharedArc(ring, neighbour) {
  const shared = ring.filter((arc) => neighbour.includes(~arc));
  if (shared.length !== 1) throw new Error(`expected 1 shared border, found ${shared.length}: is ${input} an unedited atlas?`);
  return shared[0];
}

// ── Crimea: from Russia to Ukraine ───────────────────────────────────────────
const russia = country("Russia");
const ukraine = country("Ukraine");
const crimea = russia.arcs.findIndex((arcs) =>
  geoContains(feature(atlas, { type: "Polygon", arcs }), SIMFEROPOL),
);
if (crimea < 0) throw new Error(`Russia does not contain Crimea: is ${input} an unedited atlas?`);
const [[crimeaRing]] = russia.arcs.splice(crimea, 1);
const isthmus = sharedArc(crimeaRing, ukraine.arcs[0]);
ukraine.arcs[0].splice(ukraine.arcs[0].indexOf(~isthmus), 1, ...ringAfter(crimeaRing, isthmus));

// ── Western Sahara: north to 27°40' N ────────────────────────────────────────
const sahara = country("W. Sahara");
const morocco = country("Morocco");
const oldBorder = sharedArc(sahara.arcs[0], morocco.arcs[0]);
const [coast] = ringAfter(morocco.arcs[0], ~oldBorder);

// Arc points are steps from the point before, in whole grid units.
const toGrid = (lat) => (lat - atlas.transform.translate[1]) / atlas.transform.scale[1];
const absolute = (steps) => {
  let [x, y] = [0, 0];
  return steps.map(([dx, dy]) => [(x += dx), (y += dy)]);
};
const steps = (points) => points.map(([x, y], i) => (i ? [x - points[i - 1][0], y - points[i - 1][1]] : [x, y]));

// Cut Morocco's coast at its point nearest to the UN line.
const coastPoints = absolute(atlas.arcs[coast]);
const north = toGrid(WESTERN_SAHARA_NORTH);
const cut = coastPoints.reduce((best, [, y], i) => (Math.abs(y - north) < Math.abs(coastPoints[best][1] - north) ? i : best), 0);
const inland = absolute(atlas.arcs[oldBorder]).at(-1);

// The old border line is no longer drawn, so its index now holds the southern coast.
atlas.arcs[oldBorder] = steps(coastPoints.slice(0, cut + 1));
atlas.arcs[coast] = steps(coastPoints.slice(cut));
const newBorder = atlas.arcs.push(steps([coastPoints[cut], inland])) - 1;

sahara.arcs[0].splice(sahara.arcs[0].indexOf(oldBorder) + 1, 0, newBorder);
morocco.arcs[0].splice(morocco.arcs[0].indexOf(~oldBorder), 1, ~newBorder);
// The outline of all land follows the whole coast, now in two arcs.
for (const land of atlas.objects.land.geometries) {
  for (const ring of land.arcs.flat()) {
    if (ring.includes(coast)) ring.splice(ring.indexOf(coast), 0, oldBorder);
  }
}

writeFileSync(OUTPUT, `${JSON.stringify(atlas)}\n`);
