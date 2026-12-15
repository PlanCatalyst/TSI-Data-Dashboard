import { afterEach, describe, expect, it, vi } from "vitest";

import { loadProjections } from "../loaders";
import { makeDisabledMeta, makeMeta, makeProjections } from "../../../test/fixtures/outlooks";

function mockFetch(body: unknown, ok = true, status = 200) {
  const fn = vi.fn(async () => ({ ok, status, json: async () => body }) as Response);
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadProjections", () => {
  it("fetches projections.json from the same /v1 base and returns it", async () => {
    const fetchFn = mockFetch(makeProjections());
    const data = await loadProjections("/v1", makeMeta());
    expect(fetchFn).toHaveBeenCalledWith("/v1/projections.json");
    expect(data.series.KEN.u5mr.outlook).toBe("improving");
  });

  it("does not fetch when projections are disabled", async () => {
    const fetchFn = mockFetch(makeProjections());
    await expect(loadProjections("/v1", makeDisabledMeta())).rejects.toThrow(/not available/);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("rejects a file from another pipeline run", async () => {
    mockFetch({ ...makeProjections(), pipelineRunId: "2026H1-other" });
    await expect(loadProjections("/v1", makeMeta())).rejects.toThrow(/pipeline run/);
  });

  it("rejects the retired row-array shape", async () => {
    mockFetch([]);
    await expect(loadProjections("/v1", makeMeta())).rejects.toThrow(/shape/);
  });

  it("surfaces an HTTP failure", async () => {
    mockFetch(null, false, 404);
    await expect(loadProjections("/v1", makeMeta())).rejects.toThrow(/404/);
  });
});
