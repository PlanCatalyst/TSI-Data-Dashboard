import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { getOutlookIndicator, setOutlookIndicator, useOutlookIndicator } from "../outlook-session";

beforeEach(() => {
  sessionStorage.clear();
  setOutlookIndicator(null);
});

describe("outlook indicator session pick", () => {
  it("starts empty and remembers the last pick for the session", () => {
    expect(getOutlookIndicator()).toBeNull();
    setOutlookIndicator("u5mr");
    expect(getOutlookIndicator()).toBe("u5mr");
    expect(sessionStorage.getItem("outlook.indicator")).toBe("u5mr");
  });

  it("updates every component that reads it", () => {
    const a = renderHook(() => useOutlookIndicator());
    const b = renderHook(() => useOutlookIndicator());
    act(() => a.result.current[1]("uhc"));
    expect(b.result.current[0]).toBe("uhc");
  });
});
