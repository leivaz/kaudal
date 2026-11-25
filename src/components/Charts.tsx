import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { CurrencyCode, CustomCategory } from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import {
  CashflowProjectionResult,
  CategoryComparisonItem,
  MoneyFlowSankeyData,
  MonthlyBurnupResult,
  SpendHeatmapResult,
} from '../utils/analyticsInsights';
import { formatDateShort } from '../utils/financeMath';
import { getCategoryVisual } from '../utils/categoryVisuals';

export interface MonthlyFlowDatum {
  monthKey: string;
  label: string;
  income: number;
  operatingExpense: number;
  loanPayment: number;
  net: number;
}

function formatCompactTick(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${(val / 1000).toFixed(1)}k`;
  return `${Math.round(val)}`;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(
      2
    )} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export const MonthlyCashflowChart: React.FC<{
  data: MonthlyFlowDatum[];
  currency: CurrencyCode;
  tall?: boolean;
}> = ({ data, currency, tall = false }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const { maskMoney, maskText } = usePrivacy();

  if (data.length === 0) {
    return (
      <div className="flex h-80 items-center justify-center text-sm text-slate-400">
        Sin movimientos para graficar.
      </div>
    );
  }

  const width = 780;
  const height = tall ? 380 : 320;
  const padL = 56;
  const padR = 16;
  const padT = 30;
  const padB = 36;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    100,
    ...data.flatMap((d) => [d.income, d.operatingExpense + d.loanPayment, d.net])
  );
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxVal * t);

  const groupW = plotW / data.length;
  const barW = Math.min(34, Math.max(9, groupW * 0.28));
  const showAllBarCallouts = data.length <= 9;
  const yFor = (val: number) =>
    padT + plotH - (Math.max(0, val) / maxVal) * plotH;

  const netPoints = data.map((d, i) => ({
    x: padL + groupW * i + groupW / 2,
    y: yFor(Math.max(0, d.net)),
  }));
  const netPath = buildSmoothPath(netPoints);

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-5 text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Ingresos
          </span>
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
            Egresos
          </span>
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="h-0.5 w-4 rounded bg-indigo-600 dark:bg-indigo-400" />
            Excedente neto
          </span>
        </div>
        {hovered ? (
          <div className="font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
            {hovered.label} ·{' '}
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              +{maskMoney(hovered.income, currency)}
            </span>{' '}
            ·{' '}
            <span className="font-semibold text-rose-600 dark:text-rose-400">
              -
              {maskMoney(
                hovered.operatingExpense + hovered.loanPayment,
                currency
              )}
            </span>{' '}
            · Neto {maskMoney(hovered.net, currency)}
          </div>
        ) : (
          <div className="text-[11px] text-slate-400">
            Toca o pasa el cursor sobre una columna para inspeccionar
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`${
          tall ? 'h-[340px] sm:h-[390px]' : 'h-72 sm:h-[330px]'
        } w-full overflow-visible`}
        role="img"
        aria-label="Ingresos vs gastos"
      >
        <defs>
          <linearGradient id="kaudalBarIncome" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
          <linearGradient id="kaudalBarOutflow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FB7185" />
            <stop offset="100%" stopColor="#E11D48" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, idx) => {
          const y = yFor(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                className={
                  idx === 0
                    ? 'stroke-slate-300 dark:stroke-slate-700'
                    : 'stroke-slate-200/70 dark:stroke-slate-800/80'
                }
                strokeDasharray={idx === 0 ? undefined : '4 4'}
                strokeWidth="1"
              />
              <text
                x={padL - 10}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[11px] tabular-nums dark:fill-slate-500"
              >
                {maskText(formatCompactTick(tick))}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = padL + groupW * i + groupW / 2;
          const x1 = cx - barW * 1.12;
          const x2 = cx + barW * 0.12;
          const totalOut = d.operatingExpense + d.loanPayment;
          const incY = d.income > 0 ? yFor(d.income) : padT + plotH - 4;
          const outY = totalOut > 0 ? yFor(totalOut) : padT + plotH - 4;
          const incH = Math.max(4, padT + plotH - incY);
          const outH = Math.max(4, padT + plotH - outY);
          const isHover = hoveredIdx === i;

          return (
            <g
              key={d.monthKey}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx(isHover ? null : i)}
              className="cursor-pointer"
            >
              <rect
                x={padL + groupW * i + 4}
                y={padT - 8}
                width={Math.max(8, groupW - 8)}
                height={plotH + 12}
                rx="8"
                fill={isHover ? 'rgba(79, 70, 229, 0.08)' : 'transparent'}
              />
              <rect
                x={x1}
                y={incY}
                width={barW}
                height={incH}
                rx="5"
                fill="url(#kaudalBarIncome)"
                opacity={hoveredIdx !== null && !isHover ? 0.38 : 1}
              />
              <rect
                x={x2}
                y={outY}
                width={barW}
                height={outH}
                rx="5"
                fill="url(#kaudalBarOutflow)"
                opacity={hoveredIdx !== null && !isHover ? 0.38 : 1}
              />

              {/* Direct numeric value callouts above bars */}
              {d.income > 0 && (showAllBarCallouts || isHover) && (
                <text
                  x={x1 + barW / 2}
                  y={Math.max(14, incY - 7)}
                  textAnchor="middle"
                  className="fill-emerald-700 font-mono text-[11px] font-bold tabular-nums dark:fill-emerald-300"
                  opacity={hoveredIdx !== null && !isHover ? 0.4 : 0.95}
                >
                  {maskText(formatCompactTick(d.income))}
                </text>
              )}
              {totalOut > 0 && (showAllBarCallouts || isHover) && (
                <text
                  x={x2 + barW / 2}
                  y={Math.max(14, outY - 7)}
                  textAnchor="middle"
                  className="fill-rose-700 font-mono text-[11px] font-bold tabular-nums dark:fill-rose-300"
                  opacity={hoveredIdx !== null && !isHover ? 0.4 : 0.95}
                >
                  {maskText(formatCompactTick(totalOut))}
                </text>
              )}

              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className={`text-[13px] font-bold ${
                  isHover
                    ? 'fill-slate-900 dark:fill-white'
                    : 'fill-slate-500 dark:fill-slate-400'
                }`}
              >
                {d.label}
              </text>
            </g>
          );
        })}

        {/* Net Surplus Smooth Trend Line */}
        {netPoints.length > 1 && (
          <path
            d={netPath}
            fill="none"
            className="stroke-indigo-600 dark:stroke-indigo-400"
            strokeWidth="2.5"
            strokeDasharray="4 3"
            opacity="0.85"
          />
        )}
        {netPoints.map((pt, idx) => (
          <circle
            key={data[idx].monthKey}
            cx={pt.x}
            cy={pt.y}
            r={hoveredIdx === idx ? 5 : 3.5}
            className="fill-white stroke-indigo-600 dark:fill-[#0E1525] dark:stroke-indigo-400"
            strokeWidth="2"
          />
        ))}
      </svg>
    </div>
  );
};

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export const CategoryDonutChart: React.FC<{
  slices: DonutSlice[];
  currency: CurrencyCode;
  centerLabel: string;
  emptyText?: string;
  customCategories?: CustomCategory[];
}> = ({ slices, currency, centerLabel, emptyText, customCategories }) => {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const { maskMoney } = usePrivacy();
  const total = slices.reduce((s, x) => s + x.value, 0);

  if (total <= 0) {
    return (
      <div className="flex h-72 items-center justify-center rounded-2xl border border-dashed border-slate-200 px-4 text-center text-sm font-medium text-slate-400 dark:border-slate-800">
        {emptyText ?? 'Sin movimientos registrados en el período.'}
      </div>
    );
  }

  const radius = 96;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const activeSlice = activeIdx !== null ? slices[activeIdx] : null;
  const activePct = activeSlice ? (activeSlice.value / total) * 100 : 100;

  return (
    <div className="flex flex-col gap-5">
      {/* Large Thick Segmented Donut with Dashed Inner Circle */}
      <div className="relative mx-auto flex h-64 w-64 items-center justify-center sm:h-72 sm:w-72">
        <svg viewBox="0 0 260 260" className="h-full w-full -rotate-90">
          <circle
            cx="130"
            cy="130"
            r={radius}
            fill="none"
            className="stroke-slate-100 dark:stroke-slate-800/70"
            strokeWidth="34"
          />
          {slices.map((slice, idx) => {
            const pct = slice.value / total;
            const dash = pct * circumference;
            const currentOffset = offset;
            offset += dash;
            const isHovered = activeIdx === idx;
            const gap = slices.length > 1 ? 5 : 0;
            return (
              <circle
                key={slice.label}
                cx="130"
                cy="130"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={isHovered ? 39 : 34}
                strokeDasharray={`${Math.max(2, dash - gap)} ${circumference}`}
                strokeDashoffset={-currentOffset}
                className="cursor-pointer transition-all duration-150"
                opacity={activeIdx !== null && !isHovered ? 0.3 : 1}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
                onClick={() => setActiveIdx(isHovered ? null : idx)}
              />
            );
          })}
          {/* Dashed inner ring matching mobile finance tracker reference */}
          <circle
            cx="130"
            cy="130"
            r="64"
            fill="none"
            className="stroke-slate-300/90 dark:stroke-slate-700"
            strokeWidth="2"
            strokeDasharray="4 6"
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
          <span className="font-display text-2xl font-bold tracking-tight tabular-nums text-slate-900 sm:text-3xl dark:text-white">
            {maskMoney(activeSlice ? activeSlice.value : total, currency)}
          </span>
          <span className="mt-1 max-w-[140px] truncate text-xs font-semibold text-slate-500 sm:text-sm dark:text-slate-400">
            {activeSlice ? activeSlice.label : centerLabel}
          </span>
          {activeSlice && (
            <span className="mt-0.5 font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
              {activePct.toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* Individual Rounded Category Cards with Circular Colored Icons */}
      <div className="grid grid-cols-1 gap-2.5">
        {slices.map((slice, idx) => {
          const pct = (slice.value / total) * 100;
          const isHovered = activeIdx === idx;
          const visual = getCategoryVisual(slice.label, idx, customCategories);
          const Icon = visual.icon;

          return (
            <button
              key={slice.label}
              type="button"
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              onClick={() => setActiveIdx(isHovered ? null : idx)}
              className={`flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all ${
                isHovered
                  ? 'border-indigo-500 bg-indigo-50/40 shadow-sm dark:border-indigo-500 dark:bg-indigo-950/30'
                  : 'border-slate-200/80 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800/80 dark:bg-[#141D31] dark:hover:border-slate-700'
              } ${
                activeIdx !== null && !isHovered ? 'opacity-50' : 'opacity-100'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white shadow-sm"
                  style={{ backgroundColor: slice.color }}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                    {slice.label}
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                    {pct.toFixed(0)}% del total
                  </div>
                </div>
              </div>

              <span className="shrink-0 font-mono text-base font-bold tabular-nums text-slate-900 sm:text-lg dark:text-white">
                {maskMoney(slice.value, currency)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const RadialGaugeChart: React.FC<{
  percent: number;
  label: string;
  valueLabel: string;
  strokeColor?: string;
}> = ({ percent, label, valueLabel, strokeColor = '#0D9488' }) => {
  const clamped = Math.min(100, Math.max(0, percent));
  const r = 46;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;

  return (
    <div className="relative mx-auto flex h-36 w-36 items-center justify-center">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          className="stroke-slate-100 dark:stroke-slate-800"
          strokeWidth="10"
        />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
          {valueLabel}
        </span>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {label}
        </span>
      </div>
    </div>
  );
};

export interface NetWorthChartPoint {
  key: string;
  label: string;
  liquidCash: number;
  receivable: number;
  payable: number;
  netWorth: number;
}

export const NetWorthEvolutionChart: React.FC<{
  data: NetWorthChartPoint[];
  currency: CurrencyCode;
  compact?: boolean;
}> = ({ data, currency, compact = false }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { maskMoney, maskText } = usePrivacy();

  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-sm text-slate-400">
        Sin datos suficientes para trazar la evolución.
      </div>
    );
  }

  const width = 760;
  const height = compact ? 230 : 290;
  const padL = 56;
  const padR = 18;
  const padT = 24;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = data.map((d) => d.netWorth);
  const rawMin = Math.min(0, ...vals);
  const rawMax = Math.max(100, ...vals);
  const span = Math.max(10, rawMax - rawMin);
  const yMin = rawMin - span * 0.08;
  const yMax = rawMax + span * 0.12;

  const xFor = (idx: number) =>
    data.length === 1
      ? padL + plotW / 2
      : padL + (idx / (data.length - 1)) * plotW;
  const yFor = (val: number) =>
    padT + plotH - ((val - yMin) / (yMax - yMin || 1)) * plotH;

  const points = data.map((d, i) => ({ x: xFor(i), y: yFor(d.netWorth) }));
  const linePath = buildSmoothPath(points);
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(2)} ${(
          padT + plotH
        ).toFixed(2)} L ${points[0].x.toFixed(2)} ${(padT + plotH).toFixed(2)} Z`
      : '';

  const ticks = [0, 0.33, 0.66, 1].map((t) => yMin + (yMax - yMin) * t);
  const active =
    hoverIdx !== null ? data[hoverIdx] : data[data.length - 1];
  const firstVal = data[0]?.netWorth ?? 0;
  const lastVal = data[data.length - 1]?.netWorth ?? 0;
  const delta = lastVal - firstVal;

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
          <span className="font-bold text-slate-900 dark:text-white">
            {active.label}: {maskMoney(active.netWorth, currency)}
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Cuentas {maskMoney(active.liquidCash, currency)} · Cobrar{' '}
            {maskMoney(active.receivable, currency)}
            {active.payable > 0
              ? ` · Pagar -${maskMoney(active.payable, currency)}`
              : ''}
          </span>
        </div>
        <span
          className={`font-mono text-xs font-bold tabular-nums ${
            delta >= 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          {delta >= 0 ? '+' : ''}
          {maskMoney(delta, currency)} en el periodo
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`${compact ? 'h-52' : 'h-64 sm:h-72'} w-full overflow-visible`}
        role="img"
        aria-label="Evolución del patrimonio neto"
      >
        <defs>
          <linearGradient id="kaudalNetWorthArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {ticks.map((t, i) => {
          const y = yFor(t);
          return (
            <g key={i}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                className="stroke-slate-200/75 dark:stroke-slate-800/80"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[11px] tabular-nums dark:fill-slate-500"
              >
                {maskText(formatCompactTick(t))}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#kaudalNetWorthArea)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#10B981"
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}

        {points.map((pt, i) => {
          const isActive = hoverIdx === i || (hoverIdx === null && i === points.length - 1);
          const showLabel =
            data.length <= 8 ||
            i === 0 ||
            i === data.length - 1 ||
            i % Math.ceil(data.length / 6) === 0 ||
            hoverIdx === i;
          return (
            <g
              key={data[i].key}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              onClick={() => setHoverIdx(hoverIdx === i ? null : i)}
              className="cursor-pointer"
            >
              <rect
                x={pt.x - 18}
                y={padT}
                width="36"
                height={plotH}
                fill="transparent"
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isActive ? 5.5 : 3.5}
                className="fill-white stroke-emerald-500 dark:fill-[#0E1525]"
                strokeWidth="2.5"
              />
              {showLabel && (
                <text
                  x={pt.x}
                  y={height - 10}
                  textAnchor="middle"
                  className={`text-[11px] font-bold ${
                    isActive
                      ? 'fill-slate-900 dark:fill-white'
                      : 'fill-slate-400 dark:fill-slate-500'
                  }`}
                >
                  {data[i].label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export interface DebtorBarItem {
  loanId: string;
  name: string;
  principal: number;
  interest: number;
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  paidPct: number;
  isOverdue: boolean;
  isSettled: boolean;
}

export const TopDebtorsBarChart: React.FC<{
  items: DebtorBarItem[];
  currency: CurrencyCode;
  onSelectLoan?: (loanId: string) => void;
}> = ({ items, currency, onSelectLoan }) => {
  const { maskMoney } = usePrivacy();
  if (items.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed border-slate-200 px-4 text-center text-sm text-slate-400 dark:border-slate-800">
        No hay cobros registrados para graficar.
      </div>
    );
  }

  const maxTotal = Math.max(1, ...items.map((x) => x.totalAmount));

  return (
    <div className="space-y-3.5">
      {items.slice(0, 6).map((item) => {
        const totalWidthPct = Math.max(8, (item.totalAmount / maxTotal) * 100);
        const paidShareWithinBar =
          item.totalAmount > 0 ? (item.paidAmount / item.totalAmount) * 100 : 0;

        return (
          <button
            key={item.loanId}
            type="button"
            onClick={() => onSelectLoan?.(item.loanId)}
            className="block w-full rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-left transition-colors hover:border-indigo-400 dark:border-slate-800 dark:bg-[#151F34]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                  {item.name}
                </span>
                {item.isSettled ? (
                  <span className="rounded-lg bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Cancelado
                  </span>
                ) : item.isOverdue ? (
                  <span className="rounded-lg bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                    Vencido
                  </span>
                ) : null}
              </div>

              <div className="font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                <span className="text-emerald-600 dark:text-emerald-400">
                  {maskMoney(item.paidAmount, currency)}
                </span>{' '}
                / {maskMoney(item.totalAmount, currency)} ({Math.round(item.paidPct)}%)
              </div>
            </div>

            <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
              <div
                className="flex h-full overflow-hidden rounded-full bg-amber-400/90 dark:bg-amber-500/80"
                style={{ width: `${totalWidthPct}%` }}
              >
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${paidShareWithinBar}%` }}
                />
              </div>
            </div>

            <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              <span>
                Capital {maskMoney(item.principal, currency)} · Interés{' '}
                {maskMoney(item.interest, currency)}
              </span>
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Resta {maskMoney(item.pendingAmount, currency)}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
};

export interface AccountDistItem {
  id: string;
  name: string;
  balance: number;
  color: string;
  monthlySubs: number;
}

export const AccountsDistributionChart: React.FC<{
  items: AccountDistItem[];
  currency: CurrencyCode;
}> = ({ items, currency }) => {
  const { maskMoney } = usePrivacy();
  if (items.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-slate-800">
        Sin cuentas registradas para mostrar distribución.
      </div>
    );
  }

  const positiveSum = items.reduce(
    (s, a) => s + Math.max(0, a.balance),
    0
  );

  return (
    <div className="space-y-3">
      {items.map((acc) => {
        const sharePct =
          positiveSum > 0
            ? Math.max(0, (Math.max(0, acc.balance) / positiveSum) * 100)
            : 0;
        const subLoadTooHigh = acc.monthlySubs > 0 && acc.balance < acc.monthlySubs;

        return (
          <div
            key={acc.id}
            className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full"
                  style={{ backgroundColor: acc.color }}
                />
                <span className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                  {acc.name}
                </span>
                <span className="font-mono text-xs font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                  {sharePct.toFixed(0)}%
                </span>
              </div>
              <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                {maskMoney(acc.balance, currency)}
              </span>
            </div>

            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(3, Math.round(sharePct))}%`,
                  backgroundColor: acc.color,
                }}
              />
            </div>

            {acc.monthlySubs > 0 && (
              <div
                className={`mt-1.5 font-mono text-[11px] font-semibold tabular-nums ${
                  subLoadTooHigh
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Carga mensual suscripciones: {maskMoney(acc.monthlySubs, currency)}
                {subLoadTooHigh ? ' · Saldo insuficiente' : ' · Cubierto'}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export interface WeekdaySpendItem {
  dayIndex: number;
  label: string;
  amount: number;
  count: number;
}

export const WeekdaySpendChart: React.FC<{
  data: WeekdaySpendItem[];
  currency: CurrencyCode;
}> = ({ data, currency }) => {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const { maskMoney, maskText } = usePrivacy();
  const maxAmt = Math.max(1, ...data.map((d) => d.amount));
  const totalAmt = data.reduce((s, d) => s + d.amount, 0);

  if (totalAmt <= 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-2xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-slate-800">
        Sin gastos registrados en el periodo para analizar por día.
      </div>
    );
  }

  const peakDay = [...data].sort((a, b) => b.amount - a.amount)[0];
  const inspected = activeIdx !== null ? data[activeIdx] : peakDay;

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-500 dark:text-slate-400">
          {activeIdx !== null ? 'Día seleccionado:' : 'Día de mayor gasto:'}{' '}
          <strong className="text-slate-900 dark:text-white">{inspected.label}</strong>
        </span>
        <span className="font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
          {maskMoney(inspected.amount, currency)} ({inspected.count} movs)
        </span>
      </div>

      <div className="grid h-44 grid-cols-7 items-end gap-2 pt-6">
        {data.map((d, idx) => {
          const pct = (d.amount / maxAmt) * 100;
          const isPeak = d.dayIndex === peakDay.dayIndex && d.amount > 0;
          const isHover = activeIdx === idx;
          return (
            <button
              key={d.label}
              type="button"
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              onClick={() => setActiveIdx(isHover ? null : idx)}
              className="group flex h-full flex-col items-center justify-end gap-1.5"
            >
              <span className="font-mono text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
                {d.amount > 0 ? maskText(formatCompactTick(d.amount)) : '0'}
              </span>
              <div className="flex h-28 w-full items-end justify-center rounded-xl bg-slate-100/80 p-1 dark:bg-[#151F34]">
                <div
                  className={`w-full rounded-lg transition-all ${
                    isHover || isPeak
                      ? 'bg-gradient-to-t from-rose-600 to-rose-400'
                      : 'bg-indigo-500/80 dark:bg-indigo-400/80'
                  }`}
                  style={{ height: `${Math.max(d.amount > 0 ? 10 : 3, Math.round(pct))}%` }}
                />
              </div>
              <span
                className={`text-xs font-bold ${
                  isHover || isPeak
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {d.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface InterestPrincipalData {
  grantedPrincipalRecovered: number;
  grantedInterestEarned: number;
  grantedTotalPending: number;
  receivedPrincipalPaid: number;
  receivedInterestPaid: number;
  receivedTotalPending: number;
}

export const InterestVsPrincipalChart: React.FC<{
  summary: InterestPrincipalData;
  currency: CurrencyCode;
}> = ({ summary, currency }) => {
  const { maskMoney } = usePrivacy();
  const grantedTotal =
    summary.grantedPrincipalRecovered +
    summary.grantedInterestEarned +
    summary.grantedTotalPending;
  const receivedTotal =
    summary.receivedPrincipalPaid +
    summary.receivedInterestPaid +
    summary.receivedTotalPending;

  if (grantedTotal <= 0 && receivedTotal <= 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded-2xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-slate-800">
        Sin datos de capital e intereses en préstamos.
      </div>
    );
  }

  const renderRow = (
    title: string,
    principal: number,
    interest: number,
    pending: number,
    total: number
  ) => {
    if (total <= 0) return null;
    const pPct = (principal / total) * 100;
    const iPct = (interest / total) * 100;
    const remPct = Math.max(0, 100 - pPct - iPct);

    return (
      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {title}
          </span>
          <span className="font-mono text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
            Total {maskMoney(total, currency)}
          </span>
        </div>

        <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          {pPct > 0 && (
            <div
              className="h-full bg-indigo-600 dark:bg-indigo-500"
              style={{ width: `${pPct}%` }}
            />
          )}
          {iPct > 0 && (
            <div
              className="h-full bg-emerald-500"
              style={{ width: `${iPct}%` }}
            />
          )}
          {remPct > 0 && (
            <div
              className="h-full bg-amber-400/75"
              style={{ width: `${remPct}%` }}
            />
          )}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span className="h-2 w-2 rounded-full bg-indigo-600" />
              Capital
            </div>
            <div className="mt-0.5 font-bold text-slate-900 dark:text-white">
              {maskMoney(principal, currency)}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Intereses
            </div>
            <div className="mt-0.5 font-bold text-emerald-600 dark:text-emerald-400">
              {maskMoney(interest, currency)}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Por liquidar
            </div>
            <div className="mt-0.5 font-bold text-amber-600 dark:text-amber-400">
              {maskMoney(pending, currency)}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {renderRow(
        'Cartera Por Cobrar (Capital recuperado vs. Interés ganado)',
        summary.grantedPrincipalRecovered,
        summary.grantedInterestEarned,
        summary.grantedTotalPending,
        grantedTotal
      )}
      {renderRow(
        'Deudas Por Pagar (Capital amortizado vs. Interés pagado)',
        summary.receivedPrincipalPaid,
        summary.receivedInterestPaid,
        summary.receivedTotalPending,
        receivedTotal
      )}
    </div>
  );
};

export const CashflowProjectionChart: React.FC<{
  projection: CashflowProjectionResult;
}> = ({ projection }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { maskMoney, maskText } = usePrivacy();
  const { points, displayCurrency } = projection;

  if (points.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-2xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-slate-800">
        Sin datos suficientes para proyectar liquidez.
      </div>
    );
  }

  const width = 760;
  const height = 270;
  const padL = 56;
  const padR = 16;
  const padT = 24;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = points.map((p) => p.projectedBalance);
  const rawMin = Math.min(0, ...vals);
  const rawMax = Math.max(100, ...vals);
  const span = Math.max(10, rawMax - rawMin);
  const yMin = rawMin - span * 0.08;
  const yMax = rawMax + span * 0.12;

  const xFor = (idx: number) =>
    points.length === 1
      ? padL + plotW / 2
      : padL + (idx / (points.length - 1)) * plotW;
  const yFor = (val: number) =>
    padT + plotH - ((val - yMin) / (yMax - yMin || 1)) * plotH;

  const svgPts = points.map((p, i) => ({
    x: xFor(i),
    y: yFor(p.projectedBalance),
  }));
  const linePath = buildSmoothPath(svgPts);
  const baseLineY = yFor(Math.max(yMin, 0));
  const areaPath =
    svgPts.length > 1
      ? `${linePath} L ${svgPts[svgPts.length - 1].x.toFixed(2)} ${baseLineY.toFixed(
          2
        )} L ${svgPts[0].x.toFixed(2)} ${baseLineY.toFixed(2)} Z`
      : '';

  const ticks = [0, 0.33, 0.66, 1].map((t) => yMin + (yMax - yMin) * t);
  const active = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];
  const hasDipNegative = projection.minBalance < 0;

  return (
    <div className="w-full">
      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#151F34]">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Saldo hoy
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
            {maskMoney(projection.startBalance, displayCurrency)}
          </div>
        </div>
        <div
          className={`rounded-2xl border p-3 ${
            hasDipNegative
              ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900/50 dark:bg-rose-950/30'
              : 'border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-[#151F34]'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Mínimo proyectado
          </div>
          <div
            className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
              hasDipNegative
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {maskMoney(projection.minBalance, displayCurrency)}
          </div>
          <div className="text-[10px] text-slate-400">
            {formatDateShort(projection.minBalanceDate)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#151F34]">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Cobros estimados
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            +{maskMoney(projection.totalInflows, displayCurrency)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#151F34]">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Salidas programadas
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400">
            -{maskMoney(projection.totalOutflows, displayCurrency)}
          </div>
        </div>
        <div className="col-span-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/60 p-3 sm:col-span-1 dark:border-indigo-900/50 dark:bg-indigo-950/30">
          <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
            Saldo final ({projection.days}d)
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-indigo-700 dark:text-indigo-200">
            {maskMoney(projection.endBalance, displayCurrency)}
          </div>
        </div>
      </div>

      {hasDipNegative && (
        <div className="mb-3 flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/80 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>
            Tu liquidez proyectada cae debajo de cero el{' '}
            <strong>{formatDateShort(projection.minBalanceDate)}</strong> (
            {maskMoney(projection.minBalance, displayCurrency)}).
          </span>
        </div>
      )}

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
          {formatDateShort(active.date)}: {maskMoney(active.projectedBalance, displayCurrency)}
        </span>
        {(active.inflow > 0 || active.outflow > 0) && (
          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {active.inflow > 0 && (
              <span className="mr-2 font-semibold text-emerald-600 dark:text-emerald-400">
                +{maskMoney(active.inflow, displayCurrency)}
              </span>
            )}
            {active.outflow > 0 && (
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                -{maskMoney(active.outflow, displayCurrency)}
              </span>
            )}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-60 w-full overflow-visible sm:h-68"
        role="img"
        aria-label={`Proyección de flujo de caja a ${projection.days} días`}
      >
        <defs>
          <linearGradient id="kaudalProjectionArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366F1" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#6366F1" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((t, i) => {
          const y = yFor(t);
          return (
            <g key={i}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                className="stroke-slate-200/75 dark:stroke-slate-800/80"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[11px] tabular-nums dark:fill-slate-500"
              >
                {maskText(formatCompactTick(t))}
              </text>
            </g>
          );
        })}

        {projection.minBalance < 0 && (
          <line
            x1={padL}
            x2={width - padR}
            y1={yFor(0)}
            y2={yFor(0)}
            className="stroke-rose-400/80 dark:stroke-rose-500/70"
            strokeWidth="1.5"
            strokeDasharray="6 3"
          />
        )}

        {areaPath && <path d={areaPath} fill="url(#kaudalProjectionArea)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#6366F1"
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}

        {svgPts.map((pt, i) => {
          const hasEvent = points[i].inflow > 0 || points[i].outflow > 0;
          const isHover = hoverIdx === i;
          const step = Math.max(1, Math.floor(points.length / 6));
          const showLabel =
            i === 0 || i === points.length - 1 || i % step === 0 || isHover;

          return (
            <g
              key={points[i].date}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              onClick={() => setHoverIdx(isHover ? null : i)}
              className="cursor-pointer"
            >
              <rect
                x={pt.x - 10}
                y={padT}
                width="20"
                height={plotH}
                fill="transparent"
              />
              {(hasEvent || isHover || i === 0 || i === points.length - 1) && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHover ? 5.5 : hasEvent ? 3.5 : 2.5}
                  className={
                    points[i].projectedBalance < 0
                      ? 'fill-rose-500 stroke-white dark:stroke-[#0E1525]'
                      : 'fill-white stroke-indigo-600 dark:fill-[#0E1525] dark:stroke-indigo-400'
                  }
                  strokeWidth="2"
                />
              )}
              {showLabel && (
                <text
                  x={pt.x}
                  y={height - 10}
                  textAnchor="middle"
                  className={`text-[11px] font-bold ${
                    isHover
                      ? 'fill-slate-900 dark:fill-white'
                      : 'fill-slate-400 dark:fill-slate-500'
                  }`}
                >
                  {points[i].label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const PeriodCategoryComparisonChart: React.FC<{
  items: CategoryComparisonItem[];
  currency: CurrencyCode;
  customCategories?: CustomCategory[];
}> = ({ items, currency, customCategories }) => {
  const { maskMoney } = usePrivacy();

  if (items.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded-2xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-slate-800">
        Sin categorías suficientes para comparar entre períodos.
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...items.flatMap((i) => [i.currentAmount, i.prevAmount])
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600 dark:bg-indigo-400" />
          Período actual
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-300 dark:bg-slate-600" />
          Período anterior
        </span>
      </div>

      {items.map((item, idx) => {
        const currPct = Math.round((item.currentAmount / maxVal) * 100);
        const prevPct = Math.round((item.prevAmount / maxVal) * 100);
        const visual = getCategoryVisual(item.category, idx, customCategories);
        const deltaUp = (item.deltaPct ?? 0) > 0;

        return (
          <div
            key={item.category}
            className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: visual.color }}
                />
                <span className="truncate font-display text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                  {item.category}
                </span>
              </div>

              <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                <span className="font-bold text-slate-900 dark:text-white">
                  {maskMoney(item.currentAmount, currency)}
                </span>
                <span className="text-slate-400">vs</span>
                <span className="text-slate-500 dark:text-slate-400">
                  {maskMoney(item.prevAmount, currency)}
                </span>
                {item.deltaPct !== null && (
                  <span
                    className={`rounded-lg px-1.5 py-0.5 text-[10px] font-bold ${
                      deltaUp
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                  >
                    {deltaUp ? '+' : ''}
                    {item.deltaPct}%
                  </span>
                )}
              </div>
            </div>

            <div className="mt-2.5 space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all dark:bg-indigo-400"
                  style={{ width: `${Math.max(item.currentAmount > 0 ? 4 : 0, currPct)}%` }}
                />
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/60 dark:bg-slate-800/80">
                <div
                  className="h-full rounded-full bg-slate-400/80 transition-all dark:bg-slate-600"
                  style={{ width: `${Math.max(item.prevAmount > 0 ? 4 : 0, prevPct)}%` }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ============================================================================
 * PERSONAL FINANCE CHARTS:
 * 1. MonthlyBurnupChart (Burn-up Pace vs Budget & Previous Month)
 * 2. SpendHeatmapCalendar (Monthly Expense Heatmap + No-Spend Streaks)
 * 3. MoneyFlowSankeyChart (Simplified Income -> Category Flow Ribbons)
 * ============================================================================ */

export const MonthlyBurnupChart: React.FC<{
  data: MonthlyBurnupResult;
}> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const { maskMoney } = usePrivacy();

  const { points, displayCurrency } = data;
  if (points.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-sm text-slate-400">
        Sin datos del mes para graficar el ritmo de gasto.
      </div>
    );
  }

  const width = 760;
  const height = 270;
  const padL = 56;
  const padR = 16;
  const padT = 20;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    100,
    data.budgetTarget,
    ...points.map((p) => Math.max(p.idealCum, p.prevMonthCum, p.currentCum ?? 0))
  );
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxVal * t);
  const xFor = (idx: number) =>
    points.length === 1
      ? padL + plotW / 2
      : padL + (idx / (points.length - 1)) * plotW;
  const yFor = (val: number) =>
    padT + plotH - (Math.max(0, val) / maxVal) * plotH;

  const idealPts = points.map((p, i) => ({ x: xFor(i), y: yFor(p.idealCum) }));
  const prevPts = points.map((p, i) => ({
    x: xFor(i),
    y: yFor(p.prevMonthCum),
  }));
  const currPts = points
    .map((p, i) =>
      p.currentCum === null ? null : { x: xFor(i), y: yFor(p.currentCum) }
    )
    .filter((pt): pt is { x: number; y: number } => pt !== null);

  const idealPath = `M ${idealPts[0].x.toFixed(1)} ${idealPts[0].y.toFixed(1)} L ${idealPts[idealPts.length - 1].x.toFixed(1)} ${idealPts[idealPts.length - 1].y.toFixed(1)}`;
  const prevPath = buildSmoothPath(prevPts);
  const currPath = buildSmoothPath(currPts);
  const currAreaPath =
    currPts.length > 1
      ? `${currPath} L ${currPts[currPts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${currPts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const overPace =
    hovered && hovered.currentCum !== null && hovered.currentCum > hovered.idealCum;

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-0.5 w-4 rounded-full bg-indigo-600 dark:bg-indigo-400" />
            {data.monthLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-0.5 w-4 rounded-full bg-slate-400 dark:bg-slate-500" />
            {data.prevMonthLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-amber-500" />
            {data.hasExplicitBudgets ? 'Presupuesto ideal' : 'Ritmo referencia'}
          </span>
        </div>

        <div className="font-mono text-xs tabular-nums">
          {hovered ? (
            <span className="inline-flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-200">
              <strong className="font-sans">Día {hovered.day}:</strong>
              {hovered.currentCum !== null ? (
                <span
                  className={
                    overPace
                      ? 'font-bold text-rose-600 dark:text-rose-400'
                      : 'font-bold text-indigo-600 dark:text-indigo-400'
                  }
                >
                  Actual {maskMoney(hovered.currentCum, displayCurrency)}
                </span>
              ) : (
                <span className="text-slate-400">Sin cierre</span>
              )}
              <span aria-hidden="true">·</span>
              <span>Ideal {maskMoney(hovered.idealCum, displayCurrency)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                Previo {maskMoney(hovered.prevMonthCum, displayCurrency)}
              </span>
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              Toca o pasa por un día para comparar acumulados
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none overflow-visible"
        role="img"
        aria-label="Ritmo de gasto acumulado mensual"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id="burnupFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, idx) => {
          const y = yFor(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-slate-200/80 dark:text-slate-800"
                strokeDasharray={idx === 0 ? undefined : '4 4'}
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px] dark:fill-slate-500"
              >
                {formatCompactTick(tick)}
              </text>
            </g>
          );
        })}

        {currAreaPath && <path d={currAreaPath} fill="url(#burnupFill)" />}

        <path
          d={idealPath}
          fill="none"
          stroke="#F59E0B"
          strokeWidth="2"
          strokeDasharray="6 4"
        />

        <path
          d={prevPath}
          fill="none"
          stroke="currentColor"
          className="text-slate-400/80 dark:text-slate-600"
          strokeWidth="2"
        />

        {currPts.length > 0 && (
          <path
            d={currPath}
            fill="none"
            stroke="#4F46E5"
            className="dark:stroke-indigo-400"
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}

        {points.map((p, i) => {
          const cx = xFor(i);
          const isHover = hoveredIdx === i;
          const showTickLabel =
            p.day === 1 ||
            p.day === 5 ||
            p.day === 10 ||
            p.day === 15 ||
            p.day === 20 ||
            p.day === 25 ||
            p.day === points.length;

          return (
            <g
              key={p.day}
              onMouseEnter={() => setHoveredIdx(i)}
              onClick={() => setHoveredIdx(i)}
              className="cursor-pointer"
            >
              {isHover && (
                <line
                  x1={cx}
                  x2={cx}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="currentColor"
                  className="text-indigo-300 dark:text-indigo-700"
                  strokeWidth="1.5"
                />
              )}
              <rect
                x={cx - plotW / points.length / 2}
                y={padT}
                width={Math.max(10, plotW / points.length)}
                height={plotH}
                fill="transparent"
              />
              {p.currentCum !== null &&
                (isHover || i === currPts.length - 1) && (
                  <circle
                    cx={cx}
                    cy={yFor(p.currentCum)}
                    r={isHover ? 5.5 : 4}
                    className="fill-indigo-600 stroke-white dark:fill-indigo-400 dark:stroke-[#0E1525]"
                    strokeWidth="2"
                  />
                )}
              {showTickLabel && (
                <text
                  x={cx}
                  y={height - 8}
                  textAnchor="middle"
                  className={`font-mono text-[10px] font-semibold ${
                    isHover
                      ? 'fill-slate-900 dark:fill-white'
                      : 'fill-slate-400 dark:fill-slate-500'
                  }`}
                >
                  {p.day}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export const SpendHeatmapCalendar: React.FC<{
  data: SpendHeatmapResult;
}> = ({ data }) => {
  const { maskMoney } = usePrivacy();
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const selectedCell =
    selectedDay !== null
      ? data.cells.find((c) => c.day === selectedDay) ?? null
      : null;

  const getCellStyle = (intensity: 0 | 1 | 2 | 3 | 4, isFuture: boolean) => {
    if (isFuture) {
      return 'border-slate-200/60 bg-slate-50/40 text-slate-300 dark:border-slate-800/60 dark:bg-[#101829]/40 dark:text-slate-600';
    }
    switch (intensity) {
      case 0:
        return 'border-emerald-200/90 bg-emerald-50 text-emerald-800 hover:border-emerald-400 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-300';
      case 1:
        return 'border-amber-200/90 bg-amber-50 text-amber-900 hover:border-amber-400 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200';
      case 2:
        return 'border-orange-200/90 bg-orange-100 text-orange-950 hover:border-orange-400 dark:border-orange-900/60 dark:bg-orange-950/45 dark:text-orange-200';
      case 3:
        return 'border-rose-300/90 bg-rose-200/80 text-rose-950 hover:border-rose-500 dark:border-rose-800/70 dark:bg-rose-950/65 dark:text-rose-100';
      case 4:
        return 'border-rose-500 bg-rose-600 text-white hover:bg-rose-700 dark:border-rose-500 dark:bg-rose-600';
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        {WEEKDAY_HEADERS.map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {Array.from({ length: data.leadingEmptySlots }).map((_, idx) => (
          <div key={`empty-${idx}`} aria-hidden="true" />
        ))}

        {data.cells.map((cell) => {
          const isSelected = selectedDay === cell.day;
          return (
            <button
              key={cell.dateISO}
              type="button"
              onClick={() =>
                setSelectedDay((prev) => (prev === cell.day ? null : cell.day))
              }
              title={`${formatDateShort(cell.dateISO)} · ${
                cell.amount === 0
                  ? 'Día sin gastos'
                  : `${cell.txCount} salidas`
              }`}
              className={`flex min-h-[46px] flex-col items-center justify-center rounded-xl border px-1 py-1.5 transition-all sm:min-h-[54px] ${getCellStyle(
                cell.intensity,
                cell.isFuture
              )} ${
                isSelected
                  ? 'ring-2 ring-indigo-600 ring-offset-1 dark:ring-indigo-400 dark:ring-offset-[#0E1525]'
                  : ''
              }`}
            >
              <span className="font-mono text-xs font-bold leading-none tabular-nums">
                {cell.day}
              </span>
              {!cell.isFuture && (
                <span className="mt-1 truncate font-mono text-[10px] font-semibold leading-none tabular-nums opacity-85">
                  {cell.amount === 0 ? '✓ 0' : formatCompactTick(cell.amount)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
            <span className="h-3 w-3 rounded border border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/60" />
            Día sin gasto
          </span>
          <span className="inline-flex items-center gap-1">
            <span>Bajo</span>
            <span className="h-3 w-3 rounded bg-amber-100 dark:bg-amber-950/50" />
            <span className="h-3 w-3 rounded bg-orange-200 dark:bg-orange-950/60" />
            <span className="h-3 w-3 rounded bg-rose-300 dark:bg-rose-900/70" />
            <span className="h-3 w-3 rounded bg-rose-600" />
            <span>Alto</span>
          </span>
        </div>

        <div className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
          {selectedCell ? (
            <span>
              {formatDateShort(selectedCell.dateISO)} ·{' '}
              {selectedCell.isFuture
                ? 'Día futuro'
                : selectedCell.amount === 0
                ? 'Sin gastos registrados'
                : `${maskMoney(selectedCell.amount, data.displayCurrency)} (${
                    selectedCell.txCount
                  } mov.)`}
            </span>
          ) : data.highestDay && data.highestDay.amount > 0 ? (
            <span className="text-slate-500 dark:text-slate-400">
              Pico del mes: {formatDateShort(data.highestDay.dateISO)} (
              {maskMoney(data.highestDay.amount, data.displayCurrency)})
            </span>
          ) : (
            <span className="text-slate-400">Sin gastos en este mes</span>
          )}
        </div>
      </div>
    </div>
  );
};

export const MoneyFlowSankeyChart: React.FC<{
  data: MoneyFlowSankeyData;
}> = ({ data }) => {
  const { maskMoney } = usePrivacy();
  const [activeId, setActiveId] = useState<string | null>(null);

  if (
    data.totalFlow <= 0 ||
    (data.sources.length === 0 && data.targets.length === 0)
  ) {
    return (
      <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-slate-800">
        Registra ingresos y gastos en el periodo para visualizar hacia dónde fluye tu dinero.
      </div>
    );
  }

  const rowCount = Math.max(data.sources.length, data.targets.length, 1);
  const svgH = Math.max(250, rowCount * 52 + 32);
  const svgW = 760;
  const leftNodeX = 18;
  const nodeW = 14;
  const centerX = svgW / 2 - 8;
  const rightNodeX = svgW - 18 - nodeW;
  const verticalPad = 18;
  const availH = svgH - verticalPad * 2;
  const gap = 8;

  const layoutColumn = (
    items: MoneyFlowSankeyData['sources']
  ): Array<{
    item: MoneyFlowSankeyData['sources'][number];
    y: number;
    h: number;
  }> => {
    if (items.length === 0) return [];
    const total = items.reduce((s, x) => s + x.amount, 0) || 1;
    const totalGap = gap * Math.max(0, items.length - 1);
    const usableH = Math.max(40, availH - totalGap);

    const minH = 18;
    const rawHeights = items.map((it) =>
      Math.max(minH, (it.amount / total) * usableH)
    );
    const rawSum = rawHeights.reduce((s, h) => s + h, 0);
    const scale = rawSum > usableH ? usableH / rawSum : 1;

    let cursorY =
      verticalPad + Math.max(0, (availH - (rawSum * scale + totalGap)) / 2);
    return items.map((item, idx) => {
      const h = Math.max(10, rawHeights[idx] * scale);
      const out = { item, y: cursorY, h };
      cursorY += h + gap;
      return out;
    });
  };

  const leftNodes = layoutColumn(data.sources);
  const rightNodes = layoutColumn(data.targets);
  const centerTotalH = Math.min(availH, Math.max(100, availH * 0.85));
  const centerTop = verticalPad + (availH - centerTotalH) / 2;

  const buildCenterSlices = (
    nodes: typeof leftNodes
  ): Array<{ top: number; height: number; id: string }> => {
    const sum = nodes.reduce((s, n) => s + n.item.amount, 0) || 1;
    let cur = centerTop;
    return nodes.map((n) => {
      const h = (n.item.amount / sum) * centerTotalH;
      const slice = { top: cur, height: h, id: n.item.id };
      cur += h;
      return slice;
    });
  };

  const leftCenterSlices = buildCenterSlices(leftNodes);
  const rightCenterSlices = buildCenterSlices(rightNodes);

  const ribbonPath = (
    x1: number,
    y1: number,
    h1: number,
    x2: number,
    y2: number,
    h2: number
  ) => {
    const mx = (x1 + x2) / 2;
    return [
      `M ${x1.toFixed(1)} ${y1.toFixed(1)}`,
      `C ${mx.toFixed(1)} ${y1.toFixed(1)}, ${mx.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      `L ${x2.toFixed(1)} ${(y2 + h2).toFixed(1)}`,
      `C ${mx.toFixed(1)} ${(y2 + h2).toFixed(1)}, ${mx.toFixed(1)} ${(y1 + h1).toFixed(1)}, ${x1.toFixed(1)} ${(y1 + h1).toFixed(1)}`,
      'Z',
    ].join(' ');
  };

  return (
    <div className="space-y-4">
      <div className="hidden md:block">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Diagrama de flujo del dinero"
          onMouseLeave={() => setActiveId(null)}
        >
          {leftNodes.map((n, idx) => {
            const slice = leftCenterSlices[idx];
            const isDim = activeId !== null && activeId !== n.item.id;
            return (
              <path
                key={`lpath-${n.item.id}`}
                d={ribbonPath(
                  leftNodeX + nodeW,
                  n.y,
                  n.h,
                  centerX,
                  slice.top,
                  slice.height
                )}
                fill={n.item.color}
                fillOpacity={isDim ? 0.14 : 0.34}
                className="transition-opacity"
                onMouseEnter={() => setActiveId(n.item.id)}
              />
            );
          })}

          {rightNodes.map((n, idx) => {
            const slice = rightCenterSlices[idx];
            const isDim = activeId !== null && activeId !== n.item.id;
            return (
              <path
                key={`rpath-${n.item.id}`}
                d={ribbonPath(
                  centerX + 16,
                  slice.top,
                  slice.height,
                  rightNodeX,
                  n.y,
                  n.h
                )}
                fill={n.item.color}
                fillOpacity={isDim ? 0.14 : 0.34}
                className="transition-opacity"
                onMouseEnter={() => setActiveId(n.item.id)}
              />
            );
          })}

          {/* Center hub */}
          <rect
            x={centerX}
            y={centerTop}
            width={16}
            height={centerTotalH}
            rx={6}
            className="fill-slate-800 dark:fill-slate-200"
          />
          <text
            x={centerX + 8}
            y={centerTop - 6}
            textAnchor="middle"
            className="fill-slate-500 text-[10px] font-bold dark:fill-slate-400"
          >
            Flujo {maskMoney(data.totalFlow, data.displayCurrency)}
          </text>

          {leftNodes.map((n) => (
            <g
              key={n.item.id}
              onMouseEnter={() => setActiveId(n.item.id)}
              className="cursor-pointer"
            >
              <rect
                x={leftNodeX}
                y={n.y}
                width={nodeW}
                height={n.h}
                rx={4}
                fill={n.item.color}
              />
              <text
                x={leftNodeX + nodeW + 10}
                y={n.y + n.h / 2 - 2}
                className="fill-slate-900 text-[11px] font-bold dark:fill-white"
              >
                {n.item.label}
              </text>
              <text
                x={leftNodeX + nodeW + 10}
                y={n.y + n.h / 2 + 11}
                className="fill-slate-500 font-mono text-[10px] font-semibold dark:fill-slate-400"
              >
                {maskMoney(n.item.amount, data.displayCurrency)} ({n.item.pct}%)
              </text>
            </g>
          ))}

          {rightNodes.map((n) => (
            <g
              key={n.item.id}
              onMouseEnter={() => setActiveId(n.item.id)}
              className="cursor-pointer"
            >
              <rect
                x={rightNodeX}
                y={n.y}
                width={nodeW}
                height={n.h}
                rx={4}
                fill={n.item.color}
              />
              <text
                x={rightNodeX - 10}
                y={n.y + n.h / 2 - 2}
                textAnchor="end"
                className="fill-slate-900 text-[11px] font-bold dark:fill-white"
              >
                {n.item.label}
              </text>
              <text
                x={rightNodeX - 10}
                y={n.y + n.h / 2 + 11}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[10px] font-semibold dark:fill-slate-400"
              >
                {maskMoney(n.item.amount, data.displayCurrency)} ({n.item.pct}%)
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Mobile-friendly dual column flow breakdown */}
      <div className="grid grid-cols-1 gap-4 md:hidden">
        <div>
          <div className="mb-2 text-xs font-bold text-slate-600 dark:text-slate-300">
            Fuentes de entrada ({maskMoney(data.totalFlow, data.displayCurrency)})
          </div>
          <div className="space-y-2">
            {data.sources.map((src) => (
              <div key={src.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {src.label}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {maskMoney(src.amount, data.displayCurrency)} · {src.pct}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(4, src.pct)}%`,
                      backgroundColor: src.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="mb-2 text-xs font-bold text-slate-600 dark:text-slate-300">
            Destino del dinero
          </div>
          <div className="space-y-2">
            {data.targets.map((tgt) => (
              <div key={tgt.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {tgt.label}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {maskMoney(tgt.amount, data.displayCurrency)} · {tgt.pct}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(4, tgt.pct)}%`,
                      backgroundColor: tgt.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

