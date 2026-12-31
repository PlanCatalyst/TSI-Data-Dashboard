import { beforeAll, describe, expect, it } from "vitest";

// vitest blanks CSS imports and the project has no node type definitions, so the files are read this way.
async function read(path: string): Promise<string> {
  const fs = await import(/* @vite-ignore */ "node:" + "fs");
  return fs.readFileSync(path, "utf8") as string;
}
const rootBlock = (text: string) => text.match(/^:root[\s\S]*?^}/m)?.[0] ?? "";

let tokens = "";
let page = "";
let components = "";
beforeAll(async () => {
  tokens = rootBlock(await read("src/styles/tokens.css"));
  page = rootBlock(await read("../docs/design-system/index.html"));
  components = await read("src/styles/components.css");
});

function colour(name: string): number[] {
  const value = tokens.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim() ?? "";
  const alias = value.match(/^var\((--[\w-]+)\)$/);
  if (alias) return colour(alias[1]);
  expect(value, name).toMatch(/^#[0-9A-Fa-f]{6}$/);
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
}

/** WCAG contrast ratio between two token colours. */
function contrast(a: string, b: string): number {
  const luminance = (rgb: number[]) => {
    const [r, g, bl] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(colour(a)), luminance(colour(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Distance between two token colours in OKLab x 100. About 2 is the smallest difference most people see. */
function distance(a: string, b: string): number {
  const lab = (rgb: number[]) => {
    const [r, g, bl] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const [x, y] = [lab(colour(a)), lab(colour(b))];
  return 100 * Math.hypot(...x.map((v, i) => v - y[i]));
}

describe("Map colours", () => {
  it("the design system page and tokens.css hold the same tokens", () => {
    expect(tokens).toBe(page);
  });

  it("the sea has its own token and the map uses it", () => {
    expect(colour("--map-sea")).toEqual([0xb8, 0xc5, 0xd1]);
    expect(components.match(/\.map-area-wrap \{[^}]*\}/)?.[0]).toContain("background: var(--map-sea)");
  });

  it.each(["--map-null", "--map-0", "--map-stroke"])("%s stands out from the sea by at least 1.5 to 1", (name) => {
    expect(contrast(name, "--map-sea")).toBeGreaterThanOrEqual(1.5);
  });

  const DIRECTIONS = ["better", "steady", "worse"];
  const SHADES = DIRECTIONS.flatMap((d) => [`--o-${d}`, `--o-${d}-medium`, `--o-${d}-low`]);

  it.each(DIRECTIONS)("%s gets lighter from High to Medium to Low confidence, at least 1.2 to 1 a step", (d) => {
    expect(contrast(`--o-${d}`, "--map-stroke")).toBeGreaterThan(contrast(`--o-${d}-medium`, "--map-stroke"));
    expect(contrast(`--o-${d}-medium`, "--map-stroke")).toBeGreaterThan(contrast(`--o-${d}-low`, "--map-stroke"));
    expect(contrast(`--o-${d}`, `--o-${d}-medium`)).toBeGreaterThanOrEqual(1.2);
    expect(contrast(`--o-${d}-medium`, `--o-${d}-low`)).toBeGreaterThanOrEqual(1.2);
  });

  it("every two outlook fills, the sea and the no-forecast fill are different colours", () => {
    const fills = [...SHADES, "--o-null", "--map-sea"];
    for (const [i, a] of fills.entries()) {
      for (const b of fills.slice(i + 1)) expect(distance(a, b), `${a} and ${b}`).toBeGreaterThanOrEqual(6.5);
    }
  });
});
