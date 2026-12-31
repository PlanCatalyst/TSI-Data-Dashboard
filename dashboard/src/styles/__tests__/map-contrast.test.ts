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
});
