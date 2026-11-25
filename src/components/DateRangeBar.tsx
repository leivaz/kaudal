import React from 'react';
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  Clock,
  History,
  Infinity as InfinityIcon,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DateRangePreset,
  describeDateRange,
  getMonthBounds,
  shiftISODays,
} from '../utils/dateRange';
import { getTodayISO } from '../utils/financeMath';

interface DateRangeBarProps {
  preset: DateRangePreset;
  fromDate: string;
  toDate: string;
  allowAll?: boolean;
  title?: string;
  onChange: (next: {
    preset: DateRangePreset;
    customFrom: string;
    customTo: string;
  }) => void;
}

const PRESET_OPTIONS: {
  key: DateRangePreset;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: 'today', label: 'Hoy', icon: Clock },
  { key: 'yesterday', label: 'Ayer', icon: History },
  { key: '1w', label: '1 semana', icon: CalendarDays },
  { key: '2w', label: '2 semanas', icon: CalendarRange },
  { key: 'month', label: 'Mes', icon: Calendar },
  { key: 'all', label: 'Todo', icon: InfinityIcon },
  { key: 'custom', label: 'Rango', icon: SlidersHorizontal },
];

export const DateRangeBar: React.FC<DateRangeBarProps> = ({
  preset,
  fromDate,
  toDate,
  allowAll = false,
  title = 'Periodo del reporte',
  onChange,
}) => {
  const todayISO = getTodayISO();
  const monthBounds = getMonthBounds(todayISO.slice(0, 7));

  const options = allowAll
    ? PRESET_OPTIONS
    : PRESET_OPTIONS.filter((o) => o.key !== 'all');

  const handleSelectPreset = (nextPreset: DateRangePreset) => {
    if (nextPreset === 'today') {
      onChange({ preset: 'today', customFrom: todayISO, customTo: todayISO });
    } else if (nextPreset === 'yesterday') {
      const yest = shiftISODays(todayISO, -1);
      onChange({ preset: 'yesterday', customFrom: yest, customTo: yest });
    } else if (nextPreset === '1w') {
      onChange({
        preset: '1w',
        customFrom: shiftISODays(todayISO, -6),
        customTo: todayISO,
      });
    } else if (nextPreset === '2w') {
      onChange({
        preset: '2w',
        customFrom: shiftISODays(todayISO, -13),
        customTo: todayISO,
      });
    } else if (nextPreset === 'month') {
      onChange({
        preset: 'month',
        customFrom: monthBounds.start,
        customTo: monthBounds.end,
      });
    } else if (nextPreset === 'all') {
      onChange({
        preset: 'all',
        customFrom: monthBounds.start,
        customTo: todayISO,
      });
    } else {
      onChange({
        preset: 'custom',
        customFrom: preset === 'all' ? monthBounds.start : fromDate,
        customTo: preset === 'all' ? todayISO : toDate,
      });
    }
  };

  const displayFrom = preset === 'all' ? monthBounds.start : fromDate;
  const displayTo = preset === 'all' ? todayISO : toDate;

  return (
    <section
      aria-label={title}
      className="no-print rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800/80">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <CalendarRange className="h-4 w-4" />
          </span>
          <div>
            <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {title}
            </div>
            <div className="font-mono text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
              {describeDateRange(preset, fromDate, toDate)}
            </div>
          </div>
        </div>

        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <label className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="w-11 shrink-0 sm:w-auto">Desde</span>
            <input
              type="date"
              value={displayFrom}
              onChange={(e) => {
                const nextFrom = e.target.value;
                onChange({
                  preset: 'custom',
                  customFrom: nextFrom,
                  customTo: nextFrom > displayTo ? nextFrom : displayTo,
                });
              }}
              className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 font-mono text-xs tabular-nums text-slate-900 transition-colors focus:border-indigo-600 focus:outline-none sm:flex-initial dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="w-11 shrink-0 sm:w-auto">Hasta</span>
            <input
              type="date"
              value={displayTo}
              onChange={(e) => {
                const nextTo = e.target.value;
                onChange({
                  preset: 'custom',
                  customFrom: nextTo < displayFrom ? nextTo : displayFrom,
                  customTo: nextTo,
                });
              }}
              className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 font-mono text-xs tabular-nums text-slate-900 transition-colors focus:border-indigo-600 focus:outline-none sm:flex-initial dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
            />
          </label>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {options.map(({ key, label, icon: Icon }) => {
          const active = preset === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleSelectPreset(key)}
              className={`inline-flex h-11 items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 dark:bg-indigo-500'
                  : 'border border-slate-200/80 bg-slate-50/80 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 dark:border-slate-800 dark:bg-[#151F34] dark:text-slate-300 dark:hover:border-indigo-700 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
