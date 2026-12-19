import { HC_META_KEY, isIndoorWorkoutType, parseHealthMeta, type HealthMeta } from "@/lib/healthWorkoutMeta";
import { healthAppName } from "@/lib/healthSync";

const sv = (n: number) => String(Math.round(n)).replace(".", ",");

/** Rader som visas för ett pass som importerats från Health Connect (tom lista = inget att visa). */
export function healthSummaryRows(meta: HealthMeta | null, opts: { indoor?: boolean } = {}): Array<{ label: string; value: string }> {
  if (!meta) return [];
  const indoor = meta.indoor === true || opts.indoor === true;
  const rows: Array<{ label: string; value: string }> = [];
  if (meta.kcal) rows.push({ label: "Kalorier", value: `${sv(meta.kcal)} kcal` });
  if (meta.activeKcal) rows.push({ label: "Aktiva kalorier", value: `${sv(meta.activeKcal)} kcal` });
  if (meta.avgKmh) rows.push({ label: "Fart (snitt / max)", value: `${String(meta.avgKmh).replace(".", ",")}${meta.maxKmh ? ` / ${String(meta.maxKmh).replace(".", ",")}` : ""} km/h` });
  if (meta.avgW) rows.push({ label: "Effekt (snitt / max)", value: `${sv(meta.avgW)}${meta.maxW ? ` / ${sv(meta.maxW)}` : ""} W` });
  if (meta.avgRpm) rows.push({ label: "Kadens (snitt / max)", value: `${sv(meta.avgRpm)}${meta.maxRpm ? ` / ${sv(meta.maxRpm)}` : ""} rpm` });
  if (meta.maxPulse) rows.push({ label: "Maxpuls", value: `${sv(meta.maxPulse)} bpm` });
  if (meta.elev && !indoor) rows.push({ label: "Stigning", value: `${sv(meta.elev)} m` });
  if (meta.steps) rows.push({ label: "Steg", value: sv(meta.steps) });
  if (meta.laps) rows.push({ label: "Varv", value: sv(meta.laps) });
  if (meta.segments) rows.push({ label: "Segment", value: sv(meta.segments) });
  if (meta.source) rows.push({ label: "Källa", value: meta.source });
  return rows;
}

/** Data från Health Connect som inte ryms i kortets vanliga fält (kalorier, watt, kadens, titel, anteckningar …). */
const ImportedHealthSummary = ({ loggedWeights }: { loggedWeights: unknown }) => {
  const lw = loggedWeights && typeof loggedWeights === "object" ? (loggedWeights as Record<string, unknown>) : null;
  const meta = parseHealthMeta(lw?.[HC_META_KEY]);
  // Äldre sparade pass saknar «inomhus» i metadatan – då avslöjar konditionsradens namn (Spinning …) att det var en trainer.
  const indoor = Object.keys(lw ?? {}).some((k) => k.startsWith("__cond__") && isIndoorWorkoutType(k.slice("__cond__".length)));
  const rows = healthSummaryRows(meta, { indoor });
  if (!meta || (rows.length === 0 && !meta.title && !meta.notes)) return null;
  return (
    <div className="rounded-xl bg-secondary/50 p-3 space-y-1.5" data-testid="hc-summary">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Från {healthAppName()}</p>
      {meta.title && <p className="text-sm font-semibold">{meta.title}</p>}
      {meta.notes && <p className="text-xs text-muted-foreground whitespace-pre-line">{meta.notes}</p>}
      {rows.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {rows.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-muted-foreground">{r.label}</dt>
              <dd className="text-right font-mono">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};

export default ImportedHealthSummary;
