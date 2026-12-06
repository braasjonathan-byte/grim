import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import NumberDraftInput from "@/components/NumberDraftInput";

function Harness({ initial = 5, integer = false, min = 0 }: { initial?: number; integer?: boolean; min?: number }) {
  const [v, setV] = useState(initial);
  return <div><NumberDraftInput aria-label="min" value={v} onValue={setV} integer={integer} min={min} /><output>{v}</output></div>;
}
const input = () => screen.getByLabelText("min") as HTMLInputElement;

describe("NumberDraftInput", () => {
  it("går att tömma utan att fältet fylls med 0, och rättas först vid blur", () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "" } });
    expect(input().value).toBe("");
    fireEvent.blur(input());
    expect(input().value).toBe("0");
  });
  it("kan skriva decimal med komma", () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "2," } });
    expect(input().value).toBe("2,");
    fireEvent.change(input(), { target: { value: "2,5" } });
    expect(input().value).toBe("2,5");
    fireEvent.blur(input());
    expect(input().value).toBe("2,5");
    expect(screen.getByText("2.5")).toBeTruthy();
  });
  it("heltalsfält avrundar vid blur och respekterar min", () => {
    render(<Harness integer min={1} initial={3} />);
    fireEvent.change(input(), { target: { value: "0" } });
    fireEvent.blur(input());
    expect(input().value).toBe("1");
  });
});
