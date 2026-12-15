import { act, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OutlookProvider, useOutlooks } from "../outlook-context";
import { makeDisabledMeta, makeMeta, makeProjections } from "../../test/fixtures/outlooks";
import type { MetaPayload } from "../../data/contract/types";

function wrapper(meta: MetaPayload) {
  return ({ children }: PropsWithChildren) => (
    <OutlookProvider meta={meta} baseUrl="/v1">
      {children}
    </OutlookProvider>
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("useOutlooks", () => {
  it("does not fetch until an outlook surface asks, then fetches once", async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => makeProjections() }) as Response);
    vi.stubGlobal("fetch", fetchFn);
    const { result } = renderHook(() => useOutlooks(), { wrapper: wrapper(makeMeta()) });
    expect(result.current.state).toBe("idle");
    expect(fetchFn).not.toHaveBeenCalled();

    act(() => result.current.request());
    await waitFor(() => expect(result.current.state).toBe("ready"));
    act(() => result.current.request());
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(result.current.data?.series.KEN.u5mr.outlook).toBe("improving");
  });

  it("is disabled, and never fetches, when projections are off", () => {
    const fetchFn = vi.fn();
    vi.stubGlobal("fetch", fetchFn);
    const { result } = renderHook(() => useOutlooks(), { wrapper: wrapper(makeDisabledMeta()) });
    act(() => result.current.request());
    expect(result.current.state).toBe("disabled");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("reports a fetch error and retries on request", async () => {
    let ok = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok, status: ok ? 200 : 503, json: async () => makeProjections() }) as Response),
    );
    const { result } = renderHook(() => useOutlooks(), { wrapper: wrapper(makeMeta()) });
    act(() => result.current.request());
    await waitFor(() => expect(result.current.state).toBe("error"));
    ok = true;
    act(() => result.current.request());
    await waitFor(() => expect(result.current.state).toBe("ready"));
  });
});
