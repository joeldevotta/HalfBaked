import { useLayoutEffect, useRef, useState } from "react";
import type { TrendPoint } from "../../types";

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      setWidth(w);
    });
    ro.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  return { ref, width };
}

const PAD = { top: 16, right: 8, bottom: 26, left: 30 };
const H = 232;

export function TrendChart({ data }: { data: TrendPoint[] }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const w = Math.max(width, 260);
  const innerW = w - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const max = Math.max(...data.flatMap((d) => [d.findings, d.critical]), 4);
  const top = Math.ceil(max / 4) * 4;
  const labelEvery = Math.max(1, Math.ceil(data.length / 8));

  const x = (i: number) => PAD.left + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;

  const path = (key: "findings" | "critical") =>
    data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(" ");

  const areaPath = `${path("findings")} L${x(data.length - 1).toFixed(1)},${PAD.top + innerH} L${PAD.left},${PAD.top + innerH} Z`;
  const ticks = [0, top / 2, top];
  const active = hover === null ? null : data[hover];

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height: H }}>
      <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label="Findings and critical findings over time">
        <defs>
          <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-lime)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--color-lime)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={w - PAD.right}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--color-line)"
              strokeDasharray={t === 0 ? undefined : "3 5"}
            />
            <text x={PAD.left - 8} y={y(t) + 3} textAnchor="end" className="num" fontSize="9.5" fill="var(--color-fog-2)">
              {t}
            </text>
          </g>
        ))}

        <path d={areaPath} fill="url(#trend-fill)" />
        <path
          d={path("findings")}
          fill="none"
          stroke="var(--color-lime)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={path("critical")}
          fill="none"
          stroke="#68706c"
          strokeWidth="1.2"
          strokeDasharray="4 4"
          strokeLinecap="round"
        />

        {data.map((d, i) => (
          <g key={i}>
            <rect
              x={x(i) - innerW / (data.length * 2)}
              y={PAD.top}
              width={innerW / data.length}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            />
            {(i % labelEvery === 0 || hover === i) && (
              <text
                x={x(i)}
                y={H - 6}
                textAnchor="middle"
                fontSize="9.5"
                className="num"
                fill={hover === i ? "var(--color-chalk)" : "var(--color-fog-2)"}
              >
                {d.label}
              </text>
            )}
          </g>
        ))}

        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--color-line-2)" />
            <circle cx={x(hover)} cy={y(data[hover].findings)} r="3.5" fill="var(--color-ink)" stroke="var(--color-lime)" strokeWidth="1.6" />
            <circle cx={x(hover)} cy={y(data[hover].critical)} r="3" fill="var(--color-ink)" stroke="#8b938e" strokeWidth="1.4" />
          </g>
        )}
      </svg>

      {active && hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-[132px] rounded-lg border border-line-2 bg-panel-3/95 px-3 py-2 shadow-xl backdrop-blur"
          style={{
            left: Math.min(Math.max(x(hover) - 66, 0), w - 140),
          }}
        >
          <p className="micro mb-2">{active.label}</p>
          <div className="flex items-center justify-between gap-4 text-[11px]">
            <span className="flex items-center gap-1.5 text-fog">
              <span className="size-1.5 rounded-full bg-lime" /> Findings
            </span>
            <span className="num text-chalk">{active.findings}</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-4 text-[11px]">
            <span className="flex items-center gap-1.5 text-fog">
              <span className="size-1.5 rounded-full bg-fog-2" /> Critical
            </span>
            <span className="num text-chalk">{active.critical}</span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-4 text-[11px]">
            <span className="text-fog">Scans</span>
            <span className="num text-chalk">{active.scans}</span>
          </div>
        </div>
      )}
    </div>
  );
}
