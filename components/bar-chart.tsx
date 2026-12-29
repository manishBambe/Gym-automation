/**
 * Single-series column chart. One hue (the accent), so no legend: the section title names the series.
 * Hover or keyboard focus shows the exact value, and the same numbers are available as a table.
 */
export function BarChart({ data, tableLabel, columns }: {
  /** `axis` is an optional shorter label drawn under the bar; `label` is used in the tooltip and table. */
  data: { label: string; value: number; text: string; axis?: string }[];
  tableLabel: string;
  columns: [string, string];
}) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  // With many bars, only every other axis label fits on a phone.
  const sparse = data.length > 8;
  return (
    <div>
      <div className="flex h-40 items-end gap-0.5 border-b border-line pt-5" role="list">
        {data.map((d, i) => (
          <div key={d.label} role="listitem" tabIndex={0} aria-label={`${d.label}: ${d.text}`}
               className="group relative flex h-full flex-1 items-end justify-center">
            <span
              className="w-full max-w-10 rounded-t bg-accent transition-opacity group-hover:opacity-80 group-focus:opacity-80"
              style={{ height: d.value > 0 ? `max(3px, ${(d.value / max) * 100}%)` : 0 }}
            />
            {i === peak && d.value > 0 && (
              <span className="pointer-events-none absolute text-[11px] font-semibold text-muted group-hover:hidden"
                    style={{ bottom: `calc(${(d.value / max) * 100}% + 2px)` }}>{d.text}</span>
            )}
            <span className={`pointer-events-none absolute -top-2 z-10 hidden whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-xs font-semibold text-bg group-hover:block group-focus:block ${i > data.length / 2 ? "right-0" : "left-0"}`}>
              {d.label} · {d.text}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5" aria-hidden>
        {data.map((d, i) => (
          <span key={d.label} className={`flex min-w-0 flex-1 justify-center whitespace-nowrap text-[11px] text-muted ${sparse && i % 2 ? "invisible sm:visible" : ""}`}>
            {d.axis ?? d.label}
          </span>
        ))}
      </div>
      <details className="mt-2 text-xs text-muted">
        <summary>{tableLabel}</summary>
        <table className="table mt-1">
          <thead><tr><th>{columns[0]}</th><th>{columns[1]}</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.label}><td>{d.label}</td><td className="tabular-nums">{d.text}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
