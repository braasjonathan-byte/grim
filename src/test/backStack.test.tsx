import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, act, waitFor } from "@testing-library/react";
import { useState } from "react";
import { handleBackPop, registerBackLayer, useBackLayer, __resetBackStack } from "@/lib/backStack";

const popstate = () => new Promise<void>((r) => {
  const h = () => { window.removeEventListener("popstate", h); r(); };
  window.addEventListener("popstate", h);
});

let listener: (e: PopStateEvent) => void;
beforeEach(() => {
  __resetBackStack();
  window.history.replaceState({ tab: "home" }, "", "/");
  listener = () => { handleBackPop(); };
  window.addEventListener("popstate", listener);
});
afterEach(() => window.removeEventListener("popstate", listener));

describe("bakåt-stacken", () => {
  it("bakåt stänger översta lagret och lämnar flikposten kvar", async () => {
    const close = vi.fn();
    registerBackLayer(close);
    expect(window.history.state.backLayer).toBeTruthy();
    expect(window.history.state.tab).toBe("home");
    const p = popstate();
    window.history.back();
    await p;
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("stängs lagret på annat sätt tas historikposten bort igen (ingen växande stack)", async () => {
    const before = window.history.length;
    const unregister = registerBackLayer(vi.fn());
    const p = popstate();
    unregister();
    await p;
    expect(window.history.state.backLayer).toBeUndefined();
    expect(window.history.state.tab).toBe("home");
    expect(window.history.length).toBeGreaterThanOrEqual(before);
  });

  it("hook: bakåt stänger en öppen underskärm", async () => {
    function Screen() {
      const [open, setOpen] = useState(false);
      useBackLayer(open, () => setOpen(false));
      return <div><button onClick={() => setOpen(true)}>öppna</button>{open && <p>underskärm</p>}</div>;
    }
    render(<Screen />);
    act(() => screen.getByText("öppna").click());
    expect(screen.getByText("underskärm")).toBeTruthy();
    const p = popstate();
    window.history.back();
    await p;
    await waitFor(() => expect(screen.queryByText("underskärm")).toBeNull());
  });

  it("utan öppna lager hanteras inte bakåt här", () => {
    expect(handleBackPop()).toBe(false);
  });
});

import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
describe("Radix-dialog + bakåt", () => {
  it("bakåt stänger en öppen dialog, och stängknappen heter Stäng", async () => {
    function D() {
      const [open, setOpen] = useState(true);
      return <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogTitle>Rubrik</DialogTitle><DialogDescription>x</DialogDescription></DialogContent></Dialog>;
    }
    render(<D />);
    expect(screen.getByText("Stäng")).toBeTruthy();
    const p = popstate();
    window.history.back();
    await p;
    await waitFor(() => expect(screen.queryByText("Rubrik")).toBeNull());
  });
});
