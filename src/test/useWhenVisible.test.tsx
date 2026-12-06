import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useWhenVisible } from "@/hooks/useWhenVisible";

const setVisibility = (v: "visible" | "hidden") => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
afterEach(() => setVisibility("visible"));

describe("useWhenVisible", () => {
  it("kör direkt när skärmen syns", () => {
    const fn = vi.fn();
    renderHook(() => useWhenVisible(fn, []));
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("kör inte medan skärmen är av, men när den blir synlig igen", () => {
    setVisibility("hidden");
    const fn = vi.fn();
    const { rerender } = renderHook(({ n }) => useWhenVisible(fn, [n]), { initialProps: { n: 1 } });
    rerender({ n: 2 });
    expect(fn).not.toHaveBeenCalled();
    setVisibility("visible");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
