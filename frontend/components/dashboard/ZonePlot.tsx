"use client";

import { useMemo, useRef, useState } from "react";
import type { Pitch } from "@/lib/api";
import {
  baColor,
  BA_BREAKS,
  BA_RAMP,
  heatColor,
  HEAT_RAMP,
  OTHER_SLOT,
  PITCH_SLOTS,
  RESULT_SLOTS,
  type PitchSlot,
} from "@/lib/pitchColors";
import { MIN_AB, normZ, resultOf, ZONE, zoneGrid } from "@/lib/metrics";

/*
 * Strike-zone plot, catcher's view. Three modes over the same geometry:
 *  - scatter: one mark per pitch, colored + SHAPED by pitch type (shape is
 *    the secondary encoding required by the palette's floor-band CVD ΔE),
 *    nearest-point hover within 24px so nobody has to hit a dot dead-center.
 *    `colorBy="result"` keys the marks to what the pitch came to instead.
 *  - heat: a smoothed density (Gaussian kernel per pitch, blurred onto a
 *    0.1 ft grid) in banded blobs on a single-hue sequential ramp anchored to
 *    the dark surface (near-zero recedes; max reads brightest).
 *  - zones: the rulebook zone's own 3x3, each ninth shaded by the batting
 *    average allowed there on a diverging ramp — the hot/cold read.
 * Every mode plots the batter-normalized height (see normZ), so one square
 * means the same pitch to a 6'6" hitter and a 5'8" one.
 * Tooltips enhance, never gate — the pitch log table is the table twin.
 */

export type ZonePlotMode = "scatter" | "heat" | "zones";

/** A scatter mark's legend label and slot: its pitch type, or its result. */
const encode = (p: Pitch, colorBy: "type" | "result"): [string, PitchSlot] => {
  if (colorBy === "result") {
    const r = resultOf(p);
    return [r, RESULT_SLOTS[r]];
  }
  return p.pitch_type && PITCH_SLOTS[p.pitch_type]
    ? [p.pitch_type, PITCH_SLOTS[p.pitch_type]]
    : ["OTH", OTHER_SLOT];
};

/* Geometry — 80 viewBox px per foot in both axes (true aspect). */
const PX_FT = 80;
const XD: [number, number] = [-2.5, 2.5]; // plate_x domain, ft
const ZD: [number, number] = [0, 4.8]; // plate_z domain, ft
const PAD = { l: 40, r: 12, t: 10, b: 34 };
const PLOT_W = (XD[1] - XD[0]) * PX_FT; // 400
const PLOT_H = (ZD[1] - ZD[0]) * PX_FT; // 384
const W = PAD.l + PLOT_W + PAD.r;
const H = PAD.t + PLOT_H + PAD.b;
const sx = (x: number) => PAD.l + (x - XD[0]) * PX_FT;
const sz = (z: number) => PAD.t + PLOT_H - (z - ZD[0]) * PX_FT;

const MAX_POINTS = 2000; // scatter cap; most recent pitches win
const HIT_RADIUS = 24; // nearest-point hover radius, viewBox px
const CELL_FT = 0.1; // density grid step
const BANDWIDTH_FT = 0.25; // kernel σ — how far one pitch's weight spreads
const HEAT_FLOOR = 0.08; // share of the peak below which the surface stays bare
const HEAT_X: [number, number] = [-2, 2];
const HEAT_Z: [number, number] = [0.4, 4.4];

/** Baseball's leading-zero-less average: .284, and "—" when it isn't earned. */
const fmtBA = (ba: number | null) =>
  ba === null ? "—" : ba.toFixed(3).replace(/^0/, "");

/* Theme tokens — the site is light-only, so the chrome reads its vars. */
const SURFACE = "var(--color-surface)";
const MUTED = "var(--color-ink-3)";
const GRID = "var(--color-grid)";

/* Series marks — ~9px across, 2px surface ring for overlap legibility. */
export function Mark({
  shape,
  cx,
  cy,
  color,
  r = 4.5,
}: {
  shape: string;
  cx: number;
  cy: number;
  color: string;
  r?: number;
}) {
  const common = { fill: color, stroke: SURFACE, strokeWidth: 1.6 };
  switch (shape) {
    case "square":
      return (
        <rect x={cx - r} y={cy - r} width={2 * r} height={2 * r} {...common} />
      );
    case "triangle":
      return (
        <polygon
          points={`${cx},${cy - r * 1.2} ${cx - r * 1.1},${cy + r} ${cx + r * 1.1},${cy + r}`}
          {...common}
        />
      );
    case "diamond":
      return (
        <polygon
          points={`${cx},${cy - r * 1.3} ${cx + r * 1.3},${cy} ${cx},${cy + r * 1.3} ${cx - r * 1.3},${cy}`}
          {...common}
        />
      );
    case "cross": {
      const t = r * 0.55;
      return (
        <path
          d={`M${cx - t} ${cy - r}h${2 * t}v${r - t}h${r - t}v${2 * t}h${-(r - t)}v${r - t}h${-2 * t}v${-(r - t)}h${-(r - t)}v${-2 * t}h${r - t}z`}
          {...common}
        />
      );
    }
    case "star": {
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? r * 1.4 : r * 0.6;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        pts.push(`${cx + rr * Math.cos(a)},${cy + rr * Math.sin(a)}`);
      }
      return <polygon points={pts.join(" ")} {...common} />;
    }
    default:
      return <circle cx={cx} cy={cy} r={r} {...common} />;
  }
}

interface TooltipState {
  cx: number;
  cy: number;
  title: string;
  lines: { label: string; value: string }[];
  color?: string;
}

export default function ZonePlot({
  pitches,
  mode,
  colorBy = "type",
}: {
  pitches: Pitch[];
  mode: ZonePlotMode;
  colorBy?: "type" | "result";
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [tip, setTip] = useState<TooltipState | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  /* Working set carries the normalized height alongside the pitch, so every
     mode bins and draws the same number. */
  const located = useMemo(
    () =>
      pitches.flatMap((p) => {
        const z = normZ(p);
        if (p.plate_x === null || z === null) return [];
        if (p.plate_x < XD[0] || p.plate_x > XD[1]) return [];
        if (z < ZD[0] || z > ZD[1]) return [];
        return [{ p, x: p.plate_x, z }];
      }),
    [pitches]
  );

  /* Scatter working set: precomputed screen coords, capped for render cost. */
  const pts = useMemo(() => {
    const capped =
      located.length > MAX_POINTS ? located.slice(-MAX_POINTS) : located;
    return capped.map(({ p, x, z }, i) => {
      const [label, slot] = encode(p, colorBy);
      return { p, i, label, slot, cx: sx(x), cy: sz(z) };
    });
  }, [located, colorBy]);

  /* Series legend: fixed slot color/shape per series; counts from the slice. */
  const series = useMemo(() => {
    const counts = new Map<string, { slot: PitchSlot; n: number }>();
    for (const { label, slot } of pts)
      counts.set(label, { slot, n: (counts.get(label)?.n ?? 0) + 1 });
    return [...counts.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [pts]);

  /* Kernel density over the fixed grid: every pitch adds a Gaussian bump,
     so a thin sample reads as a blob around where it went, not as speckle. */
  const heat = useMemo(() => {
    if (mode !== "heat") return null;
    const cols = Math.round((HEAT_X[1] - HEAT_X[0]) / CELL_FT);
    const rows = Math.round((HEAT_Z[1] - HEAT_Z[0]) / CELL_FT);
    const density = new Float64Array(cols * rows);
    const reach = Math.ceil((3 * BANDWIDTH_FT) / CELL_FT);
    const twoVar = 2 * BANDWIDTH_FT ** 2;
    for (const { x, z } of located) {
      /* The pitch in cell units, measured from cell centers. */
      const c0 = (x - HEAT_X[0]) / CELL_FT - 0.5;
      const r0 = (z - HEAT_Z[0]) / CELL_FT - 0.5;
      const rLo = Math.max(0, Math.floor(r0) - reach);
      const rHi = Math.min(rows - 1, Math.ceil(r0) + reach);
      const cLo = Math.max(0, Math.floor(c0) - reach);
      const cHi = Math.min(cols - 1, Math.ceil(c0) + reach);
      for (let r = rLo; r <= rHi; r++)
        for (let c = cLo; c <= cHi; c++) {
          const d2 = ((c - c0) ** 2 + (r - r0) ** 2) * CELL_FT ** 2;
          density[r * cols + c] += Math.exp(-d2 / twoVar);
        }
    }
    let max = 0;
    for (const v of density) if (v > max) max = v;
    return { density, max, cols, rows };
  }, [located, mode]);

  /* 3x3 hot/cold grid — batting average allowed per ninth of the zone. */
  const grid = useMemo(
    () => (mode === "zones" ? zoneGrid(located.map((l) => l.p)) : null),
    [located, mode]
  );

  /* Nearest-point hover: the whole plot is the hit surface. */
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (mode !== "scatter" || pts.length === 0) return;
    const rect = svgRef.current!.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    let best: (typeof pts)[number] | null = null;
    let bestD = HIT_RADIUS * HIT_RADIUS;
    for (const pt of pts) {
      const d = (pt.cx - mx) ** 2 + (pt.cy - my) ** 2;
      if (d < bestD) {
        bestD = d;
        best = pt;
      }
    }
    if (!best) {
      setTip(null);
      setHoverKey(null);
      return;
    }
    const p = best.p;
    setHoverKey(`pt-${best.i}`);
    setTip({
      cx: best.cx,
      cy: best.cy,
      color: best.slot.color,
      title: p.pitch_name ?? p.pitch_type ?? "UNKNOWN",
      lines: [
        { label: "VELO", value: p.release_speed ? `${p.release_speed.toFixed(1)} MPH` : "—" },
        { label: "COUNT", value: p.balls !== null && p.strikes !== null ? `${p.balls}-${p.strikes}` : "—" },
        { label: "RESULT", value: (p.description ?? "—").replaceAll("_", " ").toUpperCase() },
        ...(p.launch_speed !== null
          ? [{ label: "EV", value: `${p.launch_speed.toFixed(1)} MPH` }]
          : []),
        { label: "DATE", value: p.game_date ?? "—" },
      ],
    });
  };

  const clearHover = () => {
    setTip(null);
    setHoverKey(null);
  };

  const hovered = hoverKey?.startsWith("pt-")
    ? pts[Number(hoverKey.slice(3))]
    : null;

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full"
        role="img"
        aria-label={`Pitch location ${
          mode === "heat"
            ? "density heatmap"
            : mode === "zones"
              ? "batting-average-allowed grid over the strike zone"
              : `scatter plot colored by pitch ${colorBy}`
        }, catcher's view, batter-normalized height, ${located.length} pitches`}
        onPointerMove={onMove}
        onPointerLeave={clearHover}
      >
        {/* Gridlines — solid hairlines, recessive. */}
        {[-2, -1, 0, 1, 2].map((x) => (
          <line key={`gx${x}`} x1={sx(x)} y1={PAD.t} x2={sx(x)} y2={PAD.t + PLOT_H} stroke={GRID} strokeWidth={1} />
        ))}
        {[1, 2, 3, 4].map((z) => (
          <line key={`gz${z}`} x1={PAD.l} y1={sz(z)} x2={PAD.l + PLOT_W} y2={sz(z)} stroke={GRID} strokeWidth={1} />
        ))}

        {/* Heat blobs under the zone outline: banded cells, blurred so the
            grid's steps melt into contours. */}
        {mode === "heat" && heat && (
          <g filter="url(#zone-heat-blur)" pointerEvents="none">
            <defs>
              <filter id="zone-heat-blur">
                <feGaussianBlur stdDeviation={5} />
              </filter>
            </defs>
            {Array.from(heat.density, (v, i) => {
              if (v < heat.max * HEAT_FLOOR) return null;
              const c = i % heat.cols;
              const r = Math.floor(i / heat.cols);
              const size = CELL_FT * PX_FT;
              return (
                <rect
                  key={i}
                  x={sx(HEAT_X[0] + c * CELL_FT)}
                  y={sz(HEAT_Z[0] + (r + 1) * CELL_FT)}
                  width={size + 0.5}
                  height={size + 0.5}
                  fill={heatColor(v, heat.max)!}
                />
              );
            })}
          </g>
        )}

        {/* Hot/cold ninths — fill is BA allowed; the count is the caveat. */}
        {mode === "zones" &&
          grid &&
          grid.map((c) => {
            const w = ((ZONE.x2 - ZONE.x1) / 3) * PX_FT;
            const h = ((ZONE.z2 - ZONE.z1) / 3) * PX_FT;
            const x = sx(ZONE.x1) + c.col * w;
            const y = sz(ZONE.z2) + c.row * h;
            const fill = baColor(c.ba);
            const active = hoverKey === `z-${c.row}-${c.col}`;
            return (
              <g key={`z-${c.row}-${c.col}`}>
                <rect
                  x={x + 1}
                  y={y + 1}
                  width={w - 2}
                  height={h - 2}
                  fill={fill ?? SURFACE}
                  stroke={active ? "var(--color-ink)" : GRID}
                  strokeWidth={active ? 1.5 : 1}
                  onPointerEnter={() => {
                    setHoverKey(`z-${c.row}-${c.col}`);
                    setTip({
                      cx: x + w / 2,
                      cy: y + h / 2,
                      // row-major from the top is Statcast's own 1-9 numbering.
                      title: `ZONE ${c.row * 3 + c.col + 1}`,
                      lines: [
                        { label: "AVG", value: fmtBA(c.ba) },
                        { label: "H / AB", value: `${c.hits} / ${c.ab}` },
                        { label: "PITCHES", value: c.n.toLocaleString() },
                        ...(c.ba === null
                          ? [{ label: "NOTE", value: `UNDER ${MIN_AB} AB` }]
                          : []),
                      ],
                    });
                  }}
                  onPointerLeave={clearHover}
                />
                {/* Direct label: the value never depends on hover or hue. */}
                <text
                  x={x + w / 2}
                  y={y + h / 2 + 4}
                  textAnchor="middle"
                  fontSize={13}
                  fontWeight={700}
                  fill={c.ba === null ? MUTED : "#ffffff"}
                  pointerEvents="none"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {fmtBA(c.ba)}
                </text>
              </g>
            );
          })}

        {/* Strike zone backdrop + thirds. */}
        <g pointerEvents="none">
          {mode !== "zones" &&
            [1, 2].map((i) => (
            <g key={i}>
              <line
                x1={sx(ZONE.x1 + ((ZONE.x2 - ZONE.x1) / 3) * i)}
                y1={sz(ZONE.z2)}
                x2={sx(ZONE.x1 + ((ZONE.x2 - ZONE.x1) / 3) * i)}
                y2={sz(ZONE.z1)}
                stroke={GRID}
                strokeWidth={1}
              />
              <line
                x1={sx(ZONE.x1)}
                y1={sz(ZONE.z1 + ((ZONE.z2 - ZONE.z1) / 3) * i)}
                x2={sx(ZONE.x2)}
                y2={sz(ZONE.z1 + ((ZONE.z2 - ZONE.z1) / 3) * i)}
                stroke={GRID}
                strokeWidth={1}
              />
            </g>
            ))}
          <rect
            x={sx(ZONE.x1)}
            y={sz(ZONE.z2)}
            width={(ZONE.x2 - ZONE.x1) * PX_FT}
            height={(ZONE.z2 - ZONE.z1) * PX_FT}
            fill="none"
            stroke={mode === "scatter" ? MUTED : "var(--color-ink)"}
            strokeWidth={1.5}
          />
        </g>

        {/* Scatter marks. */}
        {mode === "scatter" && (
          <g>
            {pts.map(({ i, slot, cx, cy }) => (
              <Mark key={i} shape={slot.shape} cx={cx} cy={cy} color={slot.color} />
            ))}
            {hovered && (
              <circle
                cx={hovered.cx}
                cy={hovered.cy}
                r={9}
                fill="none"
                stroke="var(--color-ink)"
                strokeWidth={1.5}
                pointerEvents="none"
              />
            )}
          </g>
        )}

        {/* Axes: ticks + labels in muted ink. */}
        <line x1={PAD.l} y1={PAD.t + PLOT_H} x2={PAD.l + PLOT_W} y2={PAD.t + PLOT_H} stroke="var(--color-ink-3)" strokeWidth={1} />
        <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={PAD.t + PLOT_H} stroke="var(--color-ink-3)" strokeWidth={1} />
        {[-2, -1, 0, 1, 2].map((x) => (
          <text key={`tx${x}`} x={sx(x)} y={PAD.t + PLOT_H + 14} textAnchor="middle" fontSize={9} fill={MUTED} style={{ fontVariantNumeric: "tabular-nums" }}>
            {x}
          </text>
        ))}
        {[1, 2, 3, 4].map((z) => (
          <text key={`tz${z}`} x={PAD.l - 8} y={sz(z) + 3} textAnchor="end" fontSize={9} fill={MUTED} style={{ fontVariantNumeric: "tabular-nums" }}>
            {z}
          </text>
        ))}
        <text x={PAD.l + PLOT_W / 2} y={H - 6} textAnchor="middle" fontSize={9} fill={MUTED} letterSpacing={0.3}>
          FT FROM CENTER OF PLATE — CATCHER&apos;S VIEW
        </text>
        <text x={12} y={PAD.t + PLOT_H / 2} textAnchor="middle" fontSize={9} fill={MUTED} letterSpacing={0.3} transform={`rotate(-90 12 ${PAD.t + PLOT_H / 2})`}>
          FT OFF THE GROUND
        </text>

        {located.length === 0 && (
          <text x={PAD.l + PLOT_W / 2} y={PAD.t + PLOT_H / 2} textAnchor="middle" fontSize={12} fill={MUTED}>
            0 PITCHES IN SLICE
          </text>
        )}
      </svg>

      {/* Tooltip — value leads, series key is a colored stroke, never colored text. */}
      {tip && (
        <div
          className="pointer-events-none absolute z-20 border border-line bg-bg px-2.5 py-2 text-[12px] leading-4 whitespace-nowrap"
          style={{
            left: `${(tip.cx / W) * 100}%`,
            top: `${(tip.cy / H) * 100}%`,
            transform: `translate(-50%, ${tip.cy < H * 0.28 ? "14px" : "calc(-100% - 12px)"})`,
          }}
        >
          <p className="flex items-center gap-1.5 font-bold text-ink">
            {tip.color && (
              <span aria-hidden className="inline-block h-0.5 w-3" style={{ background: tip.color }} />
            )}
            {tip.title}
          </p>
          {tip.lines.map((l) => (
            <p key={l.label} className="flex justify-between gap-4">
              <span className="text-ink-3">{l.label}</span>
              <span className="font-bold text-ink tabular-nums">{l.value}</span>
            </p>
          ))}
        </div>
      )}

      {/* Legend: scatter = series identity (color + shape); heat = scale. */}
      {mode === "zones" ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-grid px-1 pt-2 text-[12px] text-ink-3">
          <span className="tabular-nums">COLD .000</span>
          {BA_RAMP.map((c) => (
            <span key={c} className="inline-block h-3 w-5" style={{ background: c }} aria-hidden />
          ))}
          <span className="tabular-nums">
            .{String(Math.round(BA_BREAKS[BA_BREAKS.length - 1] * 1000)).padStart(3, "0")}+ HOT
          </span>
          <span className="ml-auto">BA ALLOWED · MIN {MIN_AB} AB PER ZONE</span>
        </div>
      ) : mode === "scatter" ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-grid px-1 pt-2 text-[12px] text-ink-2">
          {series.map(([label, { slot, n }]) => (
            <span key={label} className="flex items-center gap-1.5">
              <svg width={12} height={12} viewBox="-6 -6 12 12" aria-hidden>
                <Mark shape={slot.shape} cx={0} cy={0} color={slot.color} r={3.4} />
              </svg>
              {label} <span className="text-ink-3">{n.toLocaleString()}</span>
            </span>
          ))}
          {located.length > MAX_POINTS && (
            <span className="ml-auto text-ink-3">
              LATEST {MAX_POINTS.toLocaleString()} OF {located.length.toLocaleString()} PLOTTED
            </span>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1.5 border-t border-grid px-1 pt-2 text-[12px] text-ink-3">
          <span>FEWER</span>
          <span className="inline-block h-3 w-4 border border-grid" style={{ background: SURFACE }} aria-hidden />
          {HEAT_RAMP.map((c) => (
            <span key={c} className="inline-block h-3 w-4" style={{ background: c }} aria-hidden />
          ))}
          <span>MORE</span>
        </div>
      )}
    </div>
  );
}
