import { useState } from "react";

import type { Pillar } from "../../data/contract/types";

type Series = {
  pillar: Pillar;
  data: Array<number | null>;
};

type Props = {
  years: number[];
  series: Series[];
};

// Multi-pillar line chart used inside the country detail panel. Pure SVG so it
// renders on any device without a chart library, and so iframe height tracking
// stays predictable. It draws observed scores only: a pillar outlook needs its
// own forecast, and the mean of indicator bounds is not a valid range for a
// mean (docs/spec-forecasting.md, Country panel).
export function DomainTrendsChart({ years, series }: Props) {
  const [hover, setHover] = useState<{ x: number; y: number; yearIdx: number } | null>(null);

  const W = 360;
  const H = 210;
  const PAD = { t: 25, b: 26, l: 30, r: 12 };
  const trackW = W - PAD.l - PAD.r;
  const trackH = H - PAD.t - PAD.b;
  const n = years.length;

  const xS = (i: number) => PAD.l + (n > 1 ? (i / (n - 1)) * trackW : trackW / 2);
  const yS = (v: number) => PAD.t + (1 - v / 100) * trackH;

  const yearLabelIdx = n <= 6
    ? Array.from({ length: n }, (_, i) => i)
    : [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1];

  return (
    <div>
      <div style={{ position: "relative", height: H }}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ display: "block", width: "100%", height: "100%", overflow: "visible" }}
          onMouseLeave={() => setHover(null)}
          role="img"
          aria-label="Historical pillar trends"
        >
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line x1={PAD.l} y1={yS(v)} x2={W - PAD.r} y2={yS(v)} style={{ stroke: "var(--n-100)" }} strokeWidth={1} />
              <text x={PAD.l - 5} y={yS(v) + 3.5} textAnchor="end" fontSize={9} style={{ fill: "var(--n-400)" }}>{v}</text>
            </g>
          ))}
          {yearLabelIdx.map((i) => (
            <text key={i} x={xS(i)} y={H - PAD.b + 12} textAnchor="middle" fontSize={9} style={{ fill: "var(--n-600)" }}>
              {years[i]}
            </text>
          ))}

          {series.map((s) => {
            const pts = s.data
              .map((v, i) => (v != null ? `${xS(i).toFixed(1)},${yS(v).toFixed(1)}` : null))
              .filter(Boolean)
              .join(" ");
            return (
              <g key={s.pillar.key}>
                {pts && (
                  <polyline
                    points={pts}
                    fill="none"
                    stroke={s.pillar.color}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.9}
                  />
                )}
                {s.data.map((v, i) =>
                  v == null ? null : (
                    <circle
                      key={i}
                      cx={xS(i).toFixed(1)}
                      cy={yS(v).toFixed(1)}
                      r={2.5}
                      fill={s.pillar.color}
                      onMouseEnter={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        setHover({ x: r.left + r.width / 2, y: r.top, yearIdx: i });
                      }}
                    />
                  ),
                )}
              </g>
            );
          })}
        </svg>

        {hover && (
          <div
            className="tip"
            style={{
              position: "fixed",
              left: hover.x,
              top: hover.y - 8,
              transform: "translate(-50%, -100%)",
              pointerEvents: "none",
              zIndex: "var(--z-tooltip)",
              minWidth: 150,
            }}
          >
            <b>{years[hover.yearIdx]}</b>
            {series.map((s) => {
              const val = s.data[hover.yearIdx] ?? null;
              return (
                <div key={s.pillar.key} className="row">
                  <span className="dot" style={{ background: s.pillar.color }} />
                  <span>{s.pillar.label}</span>
                  <span className="v">{val != null ? val : "no data"}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="trend-periods" style={{ marginTop: "var(--sp-2)" }}>
        {series.map((s) => (
          <span key={s.pillar.key} className="trend-period">
            <span className="trend-period-line" style={{ background: s.pillar.color }} aria-hidden="true" />
            <span className="small">{s.pillar.label}</span>
          </span>
        ))}
      </div>

    </div>
  );
}
