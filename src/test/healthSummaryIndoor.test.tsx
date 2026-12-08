import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import ImportedHealthSummary from "@/components/workout/ImportedHealthSummary";
import { HC_META_KEY } from "@/lib/healthWorkoutMeta";

describe("Från Health Connect-rutan och stigning", () => {
  it("döljer stigning på äldre inomhuspass utan inomhusmärke, men visar den utomhus", () => {
    const lw = { [HC_META_KEY]: JSON.stringify({ elev: 85, kcal: 500 }), "__cond__Spinning": JSON.stringify({ time: "60" }) };
    const spin = render(<ImportedHealthSummary loggedWeights={lw} />);
    expect(spin.container.textContent).toContain("500 kcal");
    expect(spin.container.textContent).not.toContain("Stigning");
    spin.unmount();
    const outdoor = render(<ImportedHealthSummary loggedWeights={{ [HC_META_KEY]: JSON.stringify({ elev: 85, kcal: 500 }), "__cond__Cykling": JSON.stringify({ time: "60" }) }} />);
    expect(outdoor.container.textContent).toContain("Stigning");
    outdoor.unmount();
  });
  it("döljer stigning när metadatan själv säger inomhus", () => {
    const r = render(<ImportedHealthSummary loggedWeights={{ [HC_META_KEY]: JSON.stringify({ elev: 85, kcal: 500, indoor: true }), "__cond__Cykling": JSON.stringify({ time: "60" }) }} />);
    expect(r.container.textContent).not.toContain("Stigning");
  });
});
