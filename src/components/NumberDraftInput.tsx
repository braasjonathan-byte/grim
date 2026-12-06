import { useState } from "react";
import { Input } from "@/components/ui/input";
import { parseNum } from "@/lib/inputValidation";

interface Props {
  value: number;
  onValue: (n: number) => void;
  min?: number;
  max?: number;
  /** Heltal (avrundar) eller decimaler (en decimal). */
  integer?: boolean;
  className?: string;
  "aria-label"?: string;
}

const fmt = (n: number) => String(n).replace(".", ",");

/**
 * Talfält som låter dig skriva fritt (tömma fältet, skriva «2,5») och först rättar
 * värdet när du lämnar fältet. Giltiga tal skickas vidare direkt medan du skriver.
 */
export default function NumberDraftInput({ value, onValue, min = 0, max = Number.POSITIVE_INFINITY, integer = true, className, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);

  const clamp = (n: number) => {
    const r = integer ? Math.round(n) : Math.round(n * 10) / 10;
    return Math.max(min, Math.min(max, r));
  };

  return (
    <Input
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      className={className}
      aria-label={rest["aria-label"]}
      value={draft ?? fmt(value)}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === "") return; // tömt fält: vänta tills användaren lämnar fältet
        const n = parseNum(raw);
        if (Number.isFinite(n) && /^\s*\d*[.,]?\d*\s*$/.test(raw) && /\d/.test(raw)) {
          const c = clamp(n);
          // Skicka bara vidare när värdet är giltigt utan att ändra vad användaren ser.
          if (c !== value) onValue(c);
        }
      }}
      onBlur={() => {
        const raw = draft;
        setDraft(null);
        if (raw === null) return;
        const n = parseNum(raw);
        onValue(Number.isFinite(n) && raw.trim() !== "" ? clamp(n) : clamp(min));
      }}
    />
  );
}
