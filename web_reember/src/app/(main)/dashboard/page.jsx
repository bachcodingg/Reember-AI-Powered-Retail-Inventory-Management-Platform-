"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";

function formatMoney(n) {
  const num = Number(n) || 0;
  if (num >= 1000) return `$${(num / 1000).toFixed(1)}k`;
  return `$${Math.round(num)}`;
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`;
}

function Card({ children, className = "" }) {
  return (
    <section
      className={[
        "w-full rounded-3xl bg-white border border-gray-100",
        "shadow-[0_2px_16px_0_rgba(0,0,0,0.06)]",
        className,
      ].join(" ")}
    >
      {children}
    </section>
  );
}

function Skeleton({ className = "" }) {
  return (
    <div className={["animate-pulse rounded-2xl bg-gray-100", className].join(" ")} />
  );
}

const STAT_CONFIGS = [
  {
    gradient: "from-orange-50 to-orange-100/60",
    text: "text-primary",
    border: "border-orange-200/50",
  },
  {
    gradient: "from-amber-50 to-amber-100/60",
    text: "text-secondbrown",
    border: "border-amber-200/50",
  },
  {
    gradient: "from-blue-50 to-blue-100/60",
    text: "text-secondary",
    border: "border-blue-200/50",
  },
];

function StatBlock({ value, label, index }) {
  const s = STAT_CONFIGS[index % STAT_CONFIGS.length];
  return (
    <div
      className={`flex-1 flex flex-col items-center justify-center py-5 rounded-2xl bg-gradient-to-br ${s.gradient} border ${s.border} mx-1`}
    >
      <div className={`text-2xl font-pbold ${s.text} tracking-tight`}>{value}</div>
      <div className={`mt-1 text-[11px] font-psemibold ${s.text} opacity-60 uppercase tracking-wider`}>
        {label}
      </div>
    </div>
  );
}

const DONUT_COLORS = ["#F37346", "#3F61AC", "#8B513B"];

function DonutChart({ segments, centerValue }) {
  const arcs = useMemo(() => {
    const total = segments.reduce((s, x) => s + (Number(x.value) || 0), 0);
    let angle = 0;
    return segments.map((seg, idx) => {
      const val = Number(seg.value) || 0;
      const sweep = total === 0 ? 0 : (val / total) * 360;
      const start = angle;
      const end = angle + sweep;
      angle = end;
      return {
        ...seg,
        value: val,
        startAngle: start,
        endAngle: end,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
        pct: total === 0 ? 0 : Math.round((val / total) * 100),
      };
    });
  }, [segments]);

  const cx = 80, cy = 80, outerR = 68, innerR = 48;

  return (
    <div className="flex items-center gap-5 mt-3">
      <div className="relative flex-shrink-0">
        <svg viewBox="0 0 160 160" width="160" height="160">
          <circle
            cx={cx} cy={cy} r={(outerR + innerR) / 2}
            fill="none" stroke="#F3F4F6"
            strokeWidth={outerR - innerR}
          />
          {arcs.map((a) => (
            <path
              key={a.label}
              d={arcPath(cx, cy, outerR, a.startAngle, a.endAngle)}
              fill="none"
              stroke={a.color}
              strokeWidth={outerR - innerR}
              strokeLinecap="round"
            />
          ))}
          <circle cx={cx} cy={cy} r={innerR - 3} fill="white" />
          <text x={cx} y={cy - 8} textAnchor="middle" fontSize="18" fontWeight="800" fill="#1a1a1a">
            {centerValue}
          </text>
          <text x={cx} y={cy + 10} textAnchor="middle" fontSize="10" fontWeight="600" fill="#B4918D" letterSpacing="1">
            TOTAL
          </text>
        </svg>
      </div>

      <div className="flex flex-col gap-3 flex-1 min-w-0">
        {arcs.map((a) => (
          <div key={a.label} className="flex items-center gap-2.5">
            <span
              className="flex-shrink-0 w-3 h-3 rounded-full"
              style={{ backgroundColor: a.color }}
            />
            <div className="flex flex-col flex-1 min-w-0">
              <span className="text-xs text-gray-400 font-pregular truncate">{a.label}</span>
              <div className="mt-0.5 h-1 rounded-full bg-gray-100 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${a.pct}%`, backgroundColor: a.color }}
                />
              </div>
            </div>
            <span className="text-xs font-pbold text-gray-700 flex-shrink-0">
              {formatMoney(a.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function BarChart({ values, highlightIndex }) {
  const safeValues = values.map((v) => Number(v) || 0);
  const max = Math.max(...safeValues, 1);
  const now = new Date();
  const labels = safeValues.map((_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (safeValues.length - 1 - i), 1);
    return MONTH_NAMES[d.getMonth()];
  });

  return (
    <div className="mt-4">
      <div
        className="flex items-end justify-between gap-4 px-2"
        style={{ height: "160px" }}
      >
        {safeValues.map((v, i) => {
          const heightPct = Math.max(20, Math.round((v / max) * 100));
          const isHighlight = i === highlightIndex;
          return (
            <div
              key={i}
              className="flex flex-col items-center justify-end gap-2 flex-1 h-full"
            >
              <span
                className={`text-[11px] font-pbold ${
                  isHighlight ? "text-primary" : "text-gray-300"
                }`}
              >
                {formatMoney(v)}
              </span>
              <div
                className="w-full rounded-2xl"
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: isHighlight ? "#F37346" : "#F3F4F6",
                  boxShadow: isHighlight
                    ? "0 6px 20px rgba(243,115,70,0.35)"
                    : "none",
                  minHeight: "32px",
                }}
              />
            </div>
          );
        })}
      </div>

      <div className="mx-2 mt-3 h-px bg-gray-100" />

      <div className="flex justify-between px-2 mt-2">
        {labels.map((lbl, i) => (
          <span
            key={i}
            className={`flex-1 text-center text-[11px] font-psemibold uppercase tracking-wide ${
              i === highlightIndex ? "text-primary" : "text-gray-300"
            }`}
          >
            {lbl}
          </span>
        ))}
      </div>
    </div>
  );
}

const MOCK_DASHBOARD = {
  stats: { categories: 12, totalStock: 250, value: 1604 },
  donut: [
    { label: "Category A", value: 704 },
    { label: "Category B", value: 533 },
    { label: "Category C", value: 367 },
  ],
  bars: [2100, 2380, 2600, 2488],
};

function normalizeDashboard(raw) {
  const donut = Array.isArray(raw?.donut) ? raw.donut : [];
  const donutClean = donut
    .filter((d) => d && typeof d.label === "string")
    .map((d) => ({ label: d.label, value: Number(d.value) || 0 }));
  const donutTotal = donutClean.reduce((s, d) => s + d.value, 0);
  const statsRaw = raw?.stats ?? {};
  const categories = Number(statsRaw.categories);
  const totalStock = Number(statsRaw.totalStock);
  const stats = {
    categories: Number.isFinite(categories) ? categories : donutClean.length,
    totalStock: Number.isFinite(totalStock) ? totalStock : 0,
    value: donutTotal || Number(statsRaw.value) || 0,
  };
  const barsRaw = Array.isArray(raw?.bars) ? raw.bars : [];
  const bars = barsRaw.map((v) => Number(v) || 0).filter((v) => v >= 0);
  const ok = donutClean.length > 0 && bars.length > 0;
  return ok ? { stats, donut: donutClean, bars } : null;
}

export default function DashboardPage() {
  const [status, setStatus] = useState("loading");
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setStatus("loading");
        const res = await fetch("/api/dashboard", { cache: "no-store" });
        if (!res.ok) throw new Error("API not available");
        const json = await res.json();
        if (!alive) return;
        const normalized = normalizeDashboard(json);
        if (!normalized) throw new Error("Incomplete data");
        setData(normalized);
        setStatus("ready");
      } catch {
        if (!alive) return;
        const normalizedMock = normalizeDashboard(MOCK_DASHBOARD) ?? MOCK_DASHBOARD;
        setData(normalizedMock);
        setStatus("ready");
      }
    })();
    return () => { alive = false; };
  }, []);

  return (
    <div className="w-full space-y-4">

      {/* Stat cards - always full width */}
      <Card className="p-3">
        {status === "loading" ? (
          <div className="flex gap-2">
            <Skeleton className="h-20 flex-1" />
            <Skeleton className="h-20 flex-1" />
            <Skeleton className="h-20 flex-1" />
          </div>
        ) : (
          <div className="flex gap-0">
            <StatBlock value={data.stats.categories} label="Categories" index={0} />
            <StatBlock value={data.stats.totalStock} label="Total Stock" index={1} />
            <StatBlock value={formatMoney(data.stats.value)} label="Value" index={2} />
          </div>
        )}
      </Card>

      {/* Charts - stacked on mobile, side by side on desktop */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

        {/* Inventory breakdown */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-psemibold text-gray-400 uppercase tracking-widest">
                Overview
              </p>
              <p className="text-base font-pbold text-gray-800 mt-0.5">
                Inventory breakdown
              </p>
            </div>
            <span className="flex items-center gap-1.5 text-[11px] px-3 py-1 rounded-full bg-green-50 text-green-600 font-psemibold border border-green-100">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              Live
            </span>
          </div>
          {status === "loading" ? (
            <div className="flex gap-4 mt-4">
              <Skeleton className="h-[160px] w-[160px] rounded-full flex-shrink-0" />
              <div className="flex-1 space-y-4 mt-3">
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-4/5" />
                <Skeleton className="h-5 w-3/5" />
              </div>
            </div>
          ) : (
            <DonutChart
              segments={data.donut}
              centerValue={formatMoney(data.stats.value)}
            />
          )}
        </Card>

        {/* Some Stats */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-psemibold text-gray-400 uppercase tracking-widest">
                Stats
              </p>
              <p className="text-base font-pbold text-gray-800 mt-0.5">
                Some Stats
              </p>
            </div>
            <span className="text-xs text-gray-400 font-psemibold bg-gray-50 px-3 py-1 rounded-full border border-gray-100">
              Last {status === "ready" ? data.bars.length : 4} months
            </span>
          </div>
          {status === "loading" ? (
            <Skeleton className="h-[160px] w-full mt-4" />
          ) : (
            <BarChart values={data.bars} highlightIndex={data.bars.length - 1} />
          )}
        </Card>

      </div>

      {/* CTA */}
      <Link
        href="/video-capturing"
        className="flex items-center justify-between p-5 rounded-3xl active:scale-95 transition-all"
        style={{
          background: "linear-gradient(135deg, #F37346 0%, #e8552a 100%)",
          boxShadow: "0 8px 24px rgba(243,115,70,0.35)",
        }}
      >
        <div>
          <p className="text-white font-pbold text-base">Capture new video</p>
          <p className="text-white/70 text-xs font-pregular mt-0.5">
            Add items to your inventory
          </p>
        </div>
        <span
          className="flex items-center justify-center w-10 h-10 rounded-2xl text-white text-lg font-bold"
          style={{ background: "rgba(255,255,255,0.2)" }}
        >
          →
        </span>
      </Link>

    </div>
  );
}