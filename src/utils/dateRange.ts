import { getTodayISO, toISODate } from './financeMath';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | '1w'
  | '2w'
  | 'month'
  | 'all'
  | 'custom';

export function shiftISODays(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return toISODate(dt);
}

export function getMonthBounds(ym: string): { start: string; end: string } {
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    start: `${ym}-01`,
    end: `${ym}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function formatDayMonth(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
  });
}

export function resolveDateBounds(
  preset: DateRangePreset,
  customFrom: string,
  customTo: string,
  todayISO: string = getTodayISO()
): { fromDate: string; toDate: string; isAll: boolean } {
  const monthBounds = getMonthBounds(todayISO.slice(0, 7));

  if (preset === 'today') {
    return { fromDate: todayISO, toDate: todayISO, isAll: false };
  }
  if (preset === 'yesterday') {
    const yest = shiftISODays(todayISO, -1);
    return { fromDate: yest, toDate: yest, isAll: false };
  }
  if (preset === '1w') {
    return {
      fromDate: shiftISODays(todayISO, -6),
      toDate: todayISO,
      isAll: false,
    };
  }
  if (preset === '2w') {
    return {
      fromDate: shiftISODays(todayISO, -13),
      toDate: todayISO,
      isAll: false,
    };
  }
  if (preset === 'month') {
    return {
      fromDate: monthBounds.start,
      toDate: monthBounds.end,
      isAll: false,
    };
  }
  if (preset === 'all') {
    return {
      fromDate: '1900-01-01',
      toDate: '2999-12-31',
      isAll: true,
    };
  }

  return customFrom <= customTo
    ? { fromDate: customFrom, toDate: customTo, isAll: false }
    : { fromDate: customTo, toDate: customFrom, isAll: false };
}

export function describeDateRange(
  preset: DateRangePreset,
  fromDate: string,
  toDate: string
): string {
  if (preset === 'today') return `Hoy · ${formatDayMonth(fromDate)}`;
  if (preset === 'yesterday') return `Ayer · ${formatDayMonth(fromDate)}`;
  if (preset === 'all') return 'Todo el historial';
  if (fromDate === toDate) return formatDayMonth(fromDate);
  return `${formatDayMonth(fromDate)} – ${formatDayMonth(toDate)}`;
}
