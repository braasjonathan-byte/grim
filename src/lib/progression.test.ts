import { describe, it, expect } from "vitest";
import { suggestFromRpe, suggestProgression } from "./progression";

describe("suggestFromRpe", () => {
  const sets = [{ kg: 80, reps: 8 }, { kg: 80, reps: 8 }];
  it("null utan RPE", () => expect(suggestFromRpe(sets, [null, null])).toBeNull());
  it("lätt → +2,5 kg", () => expect(suggestFromRpe(sets, [6, 7])?.kg).toBe(82.5));
  it("lagom → +1 rep", () => expect(suggestFromRpe(sets, [8, 8])).toMatchObject({ kg: 80, reps: 9 }));
  it("tungt → håll", () => expect(suggestFromRpe(sets, [9, 9])).toMatchObject({ kg: 80, reps: 8 }));
  it("max → −5 %", () => expect(suggestFromRpe(sets, [9, 10])?.kg).toBe(75));
  it("lätt vikt → +1,25", () => expect(suggestFromRpe([{ kg: 12, reps: 10 }], [7])?.kg).toBe(13.25));
});


describe("suggestProgression assisterat", () => {
  it("alla set nådde målreps → mindre hjälp", () => {
    const s = suggestProgression([{ kg: -20, reps: 8 }, { kg: -20, reps: 8 }], 8, { assisted: true })!;
    expect(s.kg).toBe(-17.5);
    expect(s.label).toContain("hjälp");
  });

  it("inte alla set nådde målreps → +1 rep på samma hjälp", () => {
    const s = suggestProgression([{ kg: -20, reps: 8 }, { kg: -20, reps: 6 }], 8, { assisted: true })!;
    expect(s.kg).toBe(-20);
    expect(s.reps).toBe(7);
    expect(s.label).toContain("kg hjälp");
  });

  it("liten hjälp som klaras av → utan hjälp", () => {
    expect(suggestProgression([{ kg: -2.5, reps: 8 }], 8, { assisted: true })!.kg).toBe(0);
  });

  it("utan assisted-flagga behandlas negativ vikt inte som kroppsvikt-förslag på mer hjälp", () => {
    // Utan flagga: topKg < 0 går till kroppsviktsgrenen (+1 rep, kg 0) – därför ska historiken skicka flaggan.
    const s = suggestProgression([{ kg: -20, reps: 8 }], 8);
    expect(s?.kg).toBe(0);
  });
});
