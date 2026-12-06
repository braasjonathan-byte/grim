import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { createTicker } from "@/lib/wallClock";
import WorkoutTimer from "@/components/WorkoutTimer";

afterEach(() => { vi.useRealTimers(); });

describe("createTicker", () => {
  it("ger 1 vid vanliga sekundtick, även med liten jitter", () => {
    let t = 0;
    const k = createTicker(() => t);
    t = 999; expect(k.take()).toBe(1);
    t = 2001; expect(k.take()).toBe(1);
  });
  it("räknar in tiden som gått när ticken uteblev (skärmlås)", () => {
    let t = 0;
    const k = createTicker(() => t);
    t = 180_400; expect(k.take()).toBe(180);
    t = 181_400; expect(k.take()).toBe(1);
  });
});

describe("WorkoutTimer räknar efter klockan", () => {
  it("visar rätt tid efter att ticken stått still", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T10:00:00"));
    const { container } = render(<WorkoutTimer />);
    fireEvent.click(container.querySelectorAll("button")[0]);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText("00:01")).toBeTruthy();
    // Skärmen låst i 3 minuter: klockan går men intervallet kördes inte.
    vi.setSystemTime(new Date("2026-12-06T10:03:01"));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText("03:02")).toBeTruthy();
  });
});
