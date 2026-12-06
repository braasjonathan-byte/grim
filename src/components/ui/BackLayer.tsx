import { useRadixBackLayer } from "@/lib/backStack";

/** Gör att Android-bakåt stänger lagret (se lib/backStack). Rendera inuti Radix-innehållet. */
export default function BackLayer() {
  useRadixBackLayer();
  return null;
}
