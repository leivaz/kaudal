import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  FileText,
  Gauge,
  Landmark,
  LayoutGrid,
  Minimize2,
  Pencil,
  PieChart,
  PiggyBank,
  Receipt,
  Scale,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  ActiveView,
  FinancialAlert,
  FinanceState,
  Loan,
  LoanDirection,
  LoanInstallment,
  QuickTemplate,
  Transaction,
} from '../types/finance';
import {
  buildDailyClosingSummary,
  buildNetWorthHistory,
  computeLiquidBalance,
  computePaydayWindowSummary,
  convertCurrency,
  diffDays,
  formatCurrency,
  formatDateShort,
  getLoanCurrency,
  getMonthlyEquivalent,
  getTodayISO,
  getTransactionCurrency,
  getTxAmountInBase,
  roundMoney,
} from '../utils/financeMath';
import {
  DateRangePreset,
  describeDateRange,
  formatDayMonth,
  getMonthBounds,
  resolveDateBounds,
  shiftISODays,
} from '../utils/dateRange';
import {
  CategoryDonutChart,
  MonthlyCashflowChart,
  MonthlyFlowDatum,
  NetWorthEvolutionChart,
} from './Charts';
import { DateRangeBar } from './DateRangeBar';
import { getCategoryVisual } from '../utils/categoryVisuals';
import { usePrivacy } from '../context/PrivacyContext';

interface DashboardViewProps {
  state: FinanceState;
  alerts: FinancialAlert[];
  onNavigate: (view: ActiveView) => void;
  onOpenPaymentModal: (loan: Loan, installment: LoanInstallment) => void;
  onOpenNewLoan: (direction?: LoanDirection) => void;
  onOpenNewTransaction: (defaultType?: 'income' | 'expense') => void;
  onEditTransaction?: (tx: Transaction) => void;
  onOpenTransfer: () => void;
  onOpenWeeklyReport?: () => void;
  onRunQuickTemplate?: (tpl: QuickTemplate) => void;
  onOpenRecurringModal?: (tab?: 'templates' | 'recurring') => void;
  onOpenBudgets?: () => void;
  isMondayReportDue?: boolean;
}

const DASHBOARD_PREFS_KEY = 'kaudal-dashboard-prefs-v1';

interface DashboardPrefs {
  compactMode: boolean;
  paydayMode: 'quincena' | 'month';
  collapsedNetWorth: boolean;
  collapsedCharts: boolean;
}

function readDashboardPrefs(): DashboardPrefs {
  try {
    const raw = localStorage.getItem(DASHBOARD_PREFS_KEY);
    if (!raw) {
      return {
        compactMode: false,
        paydayMode: 'quincena',
        collapsedNetWorth: false,
        collapsedCharts: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<DashboardPrefs>;
    return {
      compactMode: Boolean(parsed.compactMode),
      paydayMode: parsed.paydayMode === 'month' ? 'month' : 'quincena',
      collapsedNetWorth: Boolean(parsed.collapsedNetWorth),
      collapsedCharts: Boolean(parsed.collapsedCharts),
    };
  } catch {
    return {
      compactMode: false,
      paydayMode: 'quincena',
      collapsedNetWorth: false,
      collapsedCharts: false,
    };
  }
}

const DONUT_COLORS = [
  '#4F46E5',
  '#10B981',
  '#F59E0B',
  '#0EA5E9',
  '#F43F5E',
  '#64748B',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  alerts,
  onNavigate,
  onOpenPaymentModal,
  onOpenNewLoan,
  onOpenNewTransaction,
  onEditTransaction,
  onOpenTransfer,
  onOpenWeeklyReport,
  onRunQuickTemplate,
  onOpenRecurringModal,
  onOpenBudgets,
  isMondayReportDue = false,
}) => {
  const todayISO = getTodayISO();
  const { maskMoney } = usePrivacy();
  const monthBounds = useMemo(
    () => getMonthBounds(todayISO.slice(0, 7)),
    [todayISO]
  );

  const initialPrefs = useMemo(() => readDashboardPrefs(), []);
  const [compactMode, setCompactMode] = useState(initialPrefs.compactMode);
  const [paydayMode, setPaydayMode] = useState<'quincena' | 'month'>(
    initialPrefs.paydayMode
  );
  const [collapsedNetWorth, setCollapsedNetWorth] = useState(
    initialPrefs.collapsedNetWorth
  );
  const [collapsedCharts, setCollapsedCharts] = useState(
    initialPrefs.collapsedCharts
  );

  useEffect(() => {
    try {
      const nextPrefs: DashboardPrefs = {
        compactMode,
        paydayMode,
        collapsedNetWorth,
        collapsedCharts,
      };
      localStorage.setItem(DASHBOARD_PREFS_KEY, JSON.stringify(nextPrefs));
    } catch {
      // ignore storage errors
    }
  }, [compactMode, paydayMode, collapsedNetWorth, collapsedCharts]);

  const toggleCompactMode = () => {
    const next = !compactMode;
    setCompactMode(next);
    setCollapsedNetWorth(next);
    setCollapsedCharts(next);
  };

  const [preset, setPreset] = useState<DateRangePreset>('month');
  const [customFrom, setCustomFrom] = useState(monthBounds.start);
  const [customTo, setCustomTo] = useState(monthBounds.end);
  const [donutMode, setDonutMode] = useState<'expense' | 'income'>('expense');
  const [budgetTab, setBudgetTab] = useState<'payday' | 'categories'>('payday');
  const [quickSearch, setQuickSearch] = useState('');
  const [copiedClosing, setCopiedClosing] = useState(false);

  const { fromDate, toDate } = useMemo(
    () => resolveDateBounds(preset, customFrom, customTo, todayISO),
    [preset, customFrom, customTo, todayISO]
  );

  const liquidCash = useMemo(() => computeLiquidBalance(state), [state]);
  const dailyClosing = useMemo(
    () => buildDailyClosingSummary(state, todayISO),
    [state, todayISO]
  );
  const paydaySummary = useMemo(
    () => computePaydayWindowSummary(state, todayISO, paydayMode),
    [state, todayISO, paydayMode]
  );
  const netWorthSeries = useMemo(
    () => buildNetWorthHistory(state, todayISO, fromDate, toDate),
    [state, todayISO, fromDate, toDate]
  );
  const monthlySubsTotal = useMemo(
    () =>
      (state.subscriptions ?? [])
        .filter((s) => s.status === 'active')
        .reduce((sum, s) => sum + getMonthlyEquivalent(s.amount, s.cycle), 0),
    [state.subscriptions]
  );

  const budgetProgressList = useMemo(() => {
    const active = (state.budgets ?? []).filter((b) => b.monthlyLimit > 0);
    if (active.length === 0) return [];
    const currentMonth = todayISO.slice(0, 7);
    const spentMap = new Map<string, number>();
    for (const tx of state.transactions) {
      if (tx.isTransfer || tx.type !== 'expense' || !tx.date.startsWith(currentMonth)) {
        continue;
      }
      const key = tx.category.trim().toLowerCase();
      spentMap.set(
        key,
        roundMoney(
          (spentMap.get(key) ?? 0) +
            getTxAmountInBase(tx, state.accounts, state.currency, state.exchangeRates)
        )
      );
    }
    return active
      .map((b) => {
        const spent = spentMap.get(b.category.trim().toLowerCase()) ?? 0;
        const pct = Math.round((spent / b.monthlyLimit) * 100);
        return { category: b.category, limit: b.monthlyLimit, spent, pct };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [state.budgets, state.transactions, state.accounts, state.currency, state.exchangeRates, todayISO]);

  const portfolioTotals = useMemo(() => {
    let receivable = 0;
    let payable = 0;
    for (const loan of state.loans) {
      const loanCurr = getLoanCurrency(loan, state.currency);
      const pendingRaw = loan.installments.reduce(
        (sum, inst) => sum + Math.max(0, inst.totalAmount - inst.paidAmount),
        0
      );
      const pending = convertCurrency(
        pendingRaw,
        loanCurr,
        state.currency,
        state.exchangeRates
      );
      if (loan.direction === 'granted') receivable += pending;
      else payable += pending;
    }
    return {
      receivable: roundMoney(receivable),
      payable: roundMoney(payable),
      totalWithReceivables: roundMoney(liquidCash + receivable),
      netWorth: roundMoney(liquidCash + receivable - payable),
    };
  }, [state.loans, state.currency, state.exchangeRates, liquidCash]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of state.accounts) map.set(a.id, a.name);
    return map;
  }, [state.accounts]);

  const periodTransactions = useMemo(
    () =>
      state.transactions
        .filter((tx) => tx.date >= fromDate && tx.date <= toDate)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.transactions, fromDate, toDate]
  );

  const periodOperationalTransactions = useMemo(
    () => periodTransactions.filter((tx) => !tx.isTransfer),
    [periodTransactions]
  );

  const periodStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of periodOperationalTransactions) {
      const amt = getTxAmountInBase(
        tx,
        state.accounts,
        state.currency,
        state.exchangeRates
      );
      if (tx.type === 'income') income += amt;
      else expense += amt;
    }
    return {
      income: roundMoney(income),
      expense: roundMoney(expense),
      net: roundMoney(income - expense),
    };
  }, [
    periodOperationalTransactions,
    state.accounts,
    state.currency,
    state.exchangeRates,
  ]);

  const horizonEndISO = useMemo(() => {
    if (preset === 'today') return todayISO;
    if (preset === 'yesterday') return todayISO;
    if (preset === '1w') return shiftISODays(todayISO, 7);
    if (preset === '2w') return shiftISODays(todayISO, 14);
    if (preset === 'month') return monthBounds.end;
    return toDate >= todayISO ? toDate : shiftISODays(todayISO, 7);
  }, [preset, todayISO, monthBounds.end, toDate]);

  const upcomingSchedule = useMemo(() => {
    const items: {
      loan: Loan;
      installment: LoanInstallment;
      daysDiff: number;
      amountLeft: number;
    }[] = [];

    for (const loan of state.loans) {
      const unpaid = loan.installments.filter((i) => i.status !== 'paid');
      if (unpaid.length === 0) continue;
      const nextInst = unpaid[0];
      const totalLeft = unpaid.reduce(
        (sum, inst) => sum + Math.max(0, inst.totalAmount - inst.paidAmount),
        0
      );
      if (nextInst.dueDate <= horizonEndISO) {
        items.push({
          loan,
          installment: nextInst,
          daysDiff: diffDays(todayISO, nextInst.dueDate),
          amountLeft: totalLeft,
        });
      }
    }
    return items.sort((a, b) => a.daysDiff - b.daysDiff);
  }, [state.loans, todayISO, horizonEndISO]);

  const upcomingPayablesTotal = useMemo(() => {
    return upcomingSchedule
      .filter((x) => x.loan.direction === 'received')
      .reduce(
        (s, x) =>
          s +
          convertCurrency(
            x.amountLeft,
            getLoanCurrency(x.loan, state.currency),
            state.currency,
            state.exchangeRates
          ),
        0
      );
  }, [upcomingSchedule, state.currency, state.exchangeRates]);

  const netAfterUpcoming = Math.max(0, liquidCash - upcomingPayablesTotal);

  const rangeChartInfo = useMemo(() => {
    const spanDays = Math.max(1, diffDays(fromDate, toDate) + 1);
    const buckets: MonthlyFlowDatum[] = [];

    if (spanDays <= 14) {
      for (let i = 0; i < spanDays; i++) {
        const dayISO = shiftISODays(fromDate, i);
        let income = 0;
        let operatingExpense = 0;
        let loanPayment = 0;

        for (const tx of periodOperationalTransactions) {
          if (tx.date !== dayISO) continue;
          const amt = getTxAmountInBase(
            tx,
            state.accounts,
            state.currency,
            state.exchangeRates
          );
          if (tx.type === 'income') income += amt;
          else if (tx.category === 'Pago de Préstamos' || tx.loanId)
            loanPayment += amt;
          else operatingExpense += amt;
        }

        buckets.push({
          monthKey: dayISO,
          label: formatDayMonth(dayISO),
          income,
          operatingExpense,
          loanPayment,
          net: income - operatingExpense - loanPayment,
        });
      }
      return {
        data: buckets,
        granularityLabel: spanDays === 1 ? 'Detalle del día' : 'Vista diaria',
      };
    }

    if (spanDays <= 45) {
      let cursor = fromDate;
      let idx = 1;
      while (cursor <= toDate) {
        const candidateEnd = shiftISODays(cursor, 6);
        const bucketEnd = candidateEnd <= toDate ? candidateEnd : toDate;
        let income = 0;
        let operatingExpense = 0;
        let loanPayment = 0;

        for (const tx of periodOperationalTransactions) {
          if (tx.date < cursor || tx.date > bucketEnd) continue;
          const amt = getTxAmountInBase(
            tx,
            state.accounts,
            state.currency,
            state.exchangeRates
          );
          if (tx.type === 'income') income += amt;
          else if (tx.category === 'Pago de Préstamos' || tx.loanId)
            loanPayment += amt;
          else operatingExpense += amt;
        }

        const startDay = cursor.slice(8, 10);
        const endLabel = formatDayMonth(bucketEnd);
        buckets.push({
          monthKey: `${cursor}-${idx}`,
          label: `${startDay}–${endLabel}`,
          income,
          operatingExpense,
          loanPayment,
          net: income - operatingExpense - loanPayment,
        });

        cursor = shiftISODays(bucketEnd, 1);
        idx++;
      }
      return { data: buckets, granularityLabel: 'Vista semanal' };
    }

    const [sy, sm] = fromDate.split('-').map(Number);
    const [ey, em] = toDate.split('-').map(Number);
    const totalMonths = (ey - sy) * 12 + (em - sm) + 1;
    const count = Math.min(12, Math.max(1, totalMonths));

    for (let i = 0; i < count; i++) {
      const d = new Date(sy, sm - 1 + i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}`;
      const label = d.toLocaleDateString('es-ES', { month: 'short' });
      let income = 0;
      let operatingExpense = 0;
      let loanPayment = 0;

      for (const tx of periodOperationalTransactions) {
        if (!tx.date.startsWith(ym)) continue;
        const amt = getTxAmountInBase(
          tx,
          state.accounts,
          state.currency,
          state.exchangeRates
        );
        if (tx.type === 'income') income += amt;
        else if (tx.category === 'Pago de Préstamos' || tx.loanId)
          loanPayment += amt;
        else operatingExpense += amt;
      }

      buckets.push({
        monthKey: ym,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        income,
        operatingExpense,
        loanPayment,
        net: income - operatingExpense - loanPayment,
      });
    }

    return { data: buckets, granularityLabel: 'Vista mensual' };
  }, [
    fromDate,
    toDate,
    periodOperationalTransactions,
    state.accounts,
    state.currency,
    state.exchangeRates,
  ]);

  const categorySlices = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of periodOperationalTransactions) {
      if (tx.type === donutMode) {
        const amt = getTxAmountInBase(
          tx,
          state.accounts,
          state.currency,
          state.exchangeRates
        );
        map.set(tx.category, (map.get(tx.category) ?? 0) + amt);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({
        label,
        value,
        color:
          getCategoryVisual(label, i, state.customCategories).color ||
          DONUT_COLORS[i % DONUT_COLORS.length],
      }));
  }, [
    periodOperationalTransactions,
    donutMode,
    state.accounts,
    state.currency,
    state.exchangeRates,
    state.customCategories,
  ]);

  const filteredPeriodMovements = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return periodTransactions;
    return periodTransactions.filter(
      (tx) =>
        tx.description.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q) ||
        (tx.notes ?? '').toLowerCase().includes(q) ||
        (tx.tags ?? []).some((t) => t.toLowerCase().includes(q))
    );
  }, [periodTransactions, quickSearch]);

  const filteredUpcomingSchedule = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return upcomingSchedule;
    return upcomingSchedule.filter(
      ({ loan }) =>
        loan.title.toLowerCase().includes(q) ||
        loan.counterparty.toLowerCase().includes(q) ||
        (loan.notes ?? '').toLowerCase().includes(q) ||
        (loan.tags ?? []).some((t) => t.toLowerCase().includes(q))
    );
  }, [upcomingSchedule, quickSearch]);

  const groupedRecentMovements = useMemo(() => {
    const groups = new Map<
      string,
      {
        date: string;
        income: number;
        expense: number;
        items: typeof filteredPeriodMovements;
      }
    >();
    const seenTransferGroups = new Set<string>();
    for (const tx of filteredPeriodMovements) {
      if (tx.isTransfer && tx.transferGroupId) {
        if (seenTransferGroups.has(tx.transferGroupId)) continue;
        seenTransferGroups.add(tx.transferGroupId);
      }
      const totalItems = Array.from(groups.values()).reduce(
        (s, g) => s + g.items.length,
        0
      );
      if (totalItems >= 12) break;

      const existing = groups.get(tx.date) ?? {
        date: tx.date,
        income: 0,
        expense: 0,
        items: [],
      };
      if (!tx.isTransfer) {
        const amtBase = getTxAmountInBase(
          tx,
          state.accounts,
          state.currency,
          state.exchangeRates
        );
        if (tx.type === 'income') existing.income += amtBase;
        else existing.expense += amtBase;
      }
      existing.items.push(tx);
      groups.set(tx.date, existing);
    }
    return Array.from(groups.values());
  }, [
    filteredPeriodMovements,
    state.accounts,
    state.currency,
    state.exchangeRates,
  ]);

  const rangeLabel = useMemo(
    () => describeDateRange(preset, fromDate, toDate),
    [preset, fromDate, toDate]
  );

  const handleCopyDailyClosing = async () => {
    const summaryText = [
      `CIERRE DIARIO KAUDAL · ${formatDateShort(todayISO)}`,
      `Entró hoy: +${formatCurrency(dailyClosing.incomeToday, state.currency)}`,
      `Salió hoy: -${formatCurrency(dailyClosing.expenseToday, state.currency)}`,
      `Cobros de deudas hoy: +${formatCurrency(dailyClosing.loanCollectionsToday, state.currency)}`,
      `Balance neto de hoy: ${formatCurrency(dailyClosing.netToday, state.currency)}`,
      `Saldo en cuentas al cierre: ${formatCurrency(dailyClosing.closingCash, state.currency)}`,
      `Patrimonio neto: ${formatCurrency(dailyClosing.closingNetWorth, state.currency)}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedClosing(true);
      window.setTimeout(() => setCopiedClosing(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Row: Midnight Indigo Hero Balance + Patrimonio Neto Card + 4 Quick Actions */}
      <section className="grid grid-cols-1 gap-3.5 sm:gap-4 lg:grid-cols-12">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B1021] via-[#131D3B] to-[#1E1B4B] p-5 text-white shadow-md shadow-indigo-950/15 sm:p-6 lg:col-span-6">
          <div className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-indigo-500/20 blur-2xl" />

          {/* Saldo disponible en cuentas */}
          <button
            type="button"
            onClick={() => onNavigate('accounts')}
            className="group relative flex w-full items-center justify-between text-left"
          >
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-200/90 sm:text-sm">
                <Wallet className="h-4 w-4 text-emerald-400" />
                <span>Saldo en cuentas · {state.accounts.length} cuentas</span>
              </div>
              <div className="mt-1.5 font-display text-3xl font-bold tracking-tight tabular-nums text-white sm:text-4xl">
                {maskMoney(liquidCash, state.currency)}
              </div>
            </div>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-white transition-colors group-hover:bg-white/20">
              <ChevronRight className="h-5 w-5" />
            </span>
          </button>

          {/* Patrimonio Neto + Total con Por Cobrar */}
          <div className="relative mt-4 border-t border-white/15 pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-indigo-200/90">
                  Patrimonio neto (Cuentas + Por cobrar{portfolioTotals.payable > 0 ? ' − Por pagar' : ''})
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums text-emerald-400 sm:text-3xl">
                  {maskMoney(portfolioTotals.netWorth, state.currency)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] font-medium text-indigo-200/80">
                  Total con cobros
                </div>
                <div className="font-mono text-base font-bold tabular-nums text-white">
                  {maskMoney(portfolioTotals.totalWithReceivables, state.currency)}
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('loans')}
                className="rounded-2xl bg-white/10 px-3 py-2 text-left transition-colors hover:bg-white/15"
              >
                <div className="text-[11px] font-medium text-indigo-200/85">
                  Por cobrar
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-400 sm:text-sm">
                  +{maskMoney(portfolioTotals.receivable, state.currency)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('loans')}
                className="rounded-2xl bg-white/10 px-3 py-2 text-left transition-colors hover:bg-white/15"
              >
                <div className="text-[11px] font-medium text-indigo-200/85">
                  Por pagar
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-rose-300 sm:text-sm">
                  -{maskMoney(portfolioTotals.payable, state.currency)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('accounts')}
                className="rounded-2xl bg-white/10 px-3 py-2 text-left transition-colors hover:bg-white/15"
              >
                <div className="text-[11px] font-medium text-indigo-200/85">
                  Libre próximo
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-white sm:text-sm">
                  {maskMoney(netAfterUpcoming, state.currency)}
                </div>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:gap-3 lg:col-span-6">
          <button
            type="button"
            onClick={() => onOpenNewTransaction('expense')}
            className="flex min-h-[78px] flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-rose-300 sm:min-h-[112px] sm:items-start sm:justify-between sm:p-4 sm:text-left dark:border-slate-800/80 dark:bg-[#0E1525] dark:hover:border-rose-700"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 sm:h-11 sm:w-11 dark:bg-rose-950/50 dark:text-rose-400">
              <ArrowDownRight className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div className="mt-1.5 sm:mt-3">
              <div className="font-display text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                <span className="sm:hidden">Gasto</span>
                <span className="hidden sm:inline">Nuevo Gasto</span>
              </div>
              <div className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                Registrar salida
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenNewTransaction('income')}
            className="flex min-h-[78px] flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-emerald-300 sm:min-h-[112px] sm:items-start sm:justify-between sm:p-4 sm:text-left dark:border-slate-800/80 dark:bg-[#0E1525] dark:hover:border-emerald-700"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 sm:h-11 sm:w-11 dark:bg-emerald-950/50 dark:text-emerald-400">
              <ArrowUpRight className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div className="mt-1.5 sm:mt-3">
              <div className="font-display text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                <span className="sm:hidden">Ingreso</span>
                <span className="hidden sm:inline">Nuevo Ingreso</span>
              </div>
              <div className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                Sumar entrada
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenTransfer}
            className="flex min-h-[78px] flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-indigo-300 sm:min-h-[112px] sm:items-start sm:justify-between sm:p-4 sm:text-left dark:border-slate-800/80 dark:bg-[#0E1525] dark:hover:border-indigo-700"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 sm:h-11 sm:w-11 dark:bg-indigo-950/60 dark:text-indigo-400">
              <ArrowLeftRight className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div className="mt-1.5 sm:mt-3">
              <div className="font-display text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                Transferir
              </div>
              <div className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                Entre cuentas
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenNewLoan('received')}
            className="flex min-h-[78px] flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white p-2.5 text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-amber-300 sm:min-h-[112px] sm:items-start sm:justify-between sm:p-4 sm:text-left dark:border-slate-800/80 dark:bg-[#0E1525] dark:hover:border-amber-700"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 sm:h-11 sm:w-11 dark:bg-amber-950/50 dark:text-amber-400">
              <Landmark className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div className="mt-1.5 sm:mt-3">
              <div className="font-display text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                Préstamo
              </div>
              <div className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                Nuevo registro
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Compact vs Full View Switch + Date Range Selector */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Resumen operativo
          </span>
          <button
            type="button"
            onClick={toggleCompactMode}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
              compactMode
                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-indigo-300'
                : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-300'
            }`}
          >
            {compactMode ? (
              <LayoutGrid className="h-3.5 w-3.5" />
            ) : (
              <Minimize2 className="h-3.5 w-3.5" />
            )}
            <span>{compactMode ? 'Vista compacta activa' : 'Vista compacta'}</span>
          </button>
        </div>

        <DateRangeBar
          preset={preset}
          fromDate={fromDate}
          toDate={toDate}
          title="Periodo del reporte y movimientos"
          onChange={({ preset: nextPreset, customFrom: f, customTo: t }) => {
            setPreset(nextPreset);
            setCustomFrom(f);
            setCustomTo(t);
          }}
        />
      </div>

      {/* Unified Tabbed Budget Card: Quincena + Categorías */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 sm:h-10 sm:w-10 dark:bg-indigo-950/60 dark:text-indigo-400">
              {budgetTab === 'payday' ? (
                <CalendarClock className="h-4 w-4 sm:h-5 sm:w-5" />
              ) : (
                <Gauge className="h-4 w-4 sm:h-5 sm:w-5" />
              )}
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                {budgetTab === 'payday'
                  ? `Quincena · ${paydaySummary.cutoffLabel}`
                  : `Presupuestos del mes (${budgetProgressList.length})`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {budgetTab === 'payday'
                  ? `Hasta el ${formatDateShort(paydaySummary.cutoffDateISO)} · ${paydaySummary.daysLeft} día${
                      paydaySummary.daysLeft === 1 ? '' : 's'
                    }`
                  : 'Límites mensuales por categoría'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenBudgets && (
              <div className="flex items-center gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-[#151F34]">
                <button
                  type="button"
                  onClick={() => setBudgetTab('payday')}
                  className={`h-8 rounded-xl px-3 text-xs font-bold transition-colors ${
                    budgetTab === 'payday'
                      ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Quincena
                </button>
                <button
                  type="button"
                  onClick={() => setBudgetTab('categories')}
                  className={`h-8 rounded-xl px-3 text-xs font-bold transition-colors ${
                    budgetTab === 'categories'
                      ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Categorías{budgetProgressList.length > 0 ? ` (${budgetProgressList.length})` : ''}
                </button>
              </div>
            )}

            {budgetTab === 'payday' ? (
              <div className="flex items-center gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-[#151F34]">
                <button
                  type="button"
                  onClick={() => setPaydayMode('quincena')}
                  className={`h-8 rounded-xl px-2.5 text-xs font-bold transition-colors ${
                    paydayMode === 'quincena'
                      ? 'bg-white text-indigo-700 shadow-xs dark:bg-[#0E1525] dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  15 y 30
                </button>
                <button
                  type="button"
                  onClick={() => setPaydayMode('month')}
                  className={`h-8 rounded-xl px-2.5 text-xs font-bold transition-colors ${
                    paydayMode === 'month'
                      ? 'bg-white text-indigo-700 shadow-xs dark:bg-[#0E1525] dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Fin de mes
                </button>
              </div>
            ) : (
              onOpenBudgets && (
                <button
                  type="button"
                  onClick={onOpenBudgets}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300"
                >
                  <Gauge className="h-3.5 w-3.5" />
                  <span>
                    {budgetProgressList.length > 0 ? 'Gestionar límites' : 'Configurar'}
                  </span>
                </button>
              )
            )}
          </div>
        </div>

        {budgetTab === 'payday' ? (
          <>
            <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-2xl border border-indigo-200/70 bg-indigo-50/60 px-4 py-3 sm:col-span-2 lg:col-span-2 dark:border-indigo-900/50 dark:bg-indigo-950/25">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                    Disponible libre del corte
                  </span>
                  <span className="font-mono text-[11px] font-bold tabular-nums text-indigo-700 dark:text-indigo-300">
                    {maskMoney(paydaySummary.dailyAllowance, state.currency)}/día
                  </span>
                </div>
                <div
                  className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                    paydaySummary.freeUntilPayday >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {maskMoney(paydaySummary.freeUntilPayday, state.currency)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Liquidez menos compromisos programados antes del corte
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:contents">
                <div className="rounded-2xl bg-slate-50/90 px-3 py-2.5 dark:bg-[#151F34]">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Liquidez
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 sm:text-base dark:text-white">
                    {maskMoney(paydaySummary.liquidCash, state.currency)}
                  </div>
                </div>

                <div className="rounded-2xl bg-rose-50/70 px-3 py-2.5 dark:bg-rose-950/25">
                  <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                    Compromisos
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-rose-700 sm:text-base dark:text-rose-400">
                    -{maskMoney(paydaySummary.totalCommitments, state.currency)}
                  </div>
                </div>

                <div className="rounded-2xl bg-emerald-50/70 px-3 py-2.5 dark:bg-emerald-950/25">
                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Cobros
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-emerald-700 sm:text-base dark:text-emerald-400">
                    +{maskMoney(paydaySummary.expectedCollections, state.currency)}
                  </div>
                </div>
              </div>
            </div>

            {onOpenBudgets && budgetProgressList.some((b) => b.pct >= 80) && (
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
                <span className="font-medium text-amber-700 dark:text-amber-300">
                  {budgetProgressList.filter((b) => b.pct >= 80).length} categoría(s) cerca o sobre el límite mensual
                </span>
                <button
                  type="button"
                  onClick={() => setBudgetTab('categories')}
                  className="font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Ver categorías
                </button>
              </div>
            )}
          </>
        ) : budgetProgressList.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Asigna topes mensuales por categoría (ej. Alimentación, Transporte) para ver alertas antes de pasarte.
          </p>
        ) : (
          <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {budgetProgressList.slice(0, 6).map((b) => (
              <button
                key={b.category}
                type="button"
                onClick={onOpenBudgets}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-left transition-colors hover:border-indigo-400 dark:border-slate-800 dark:bg-[#151F34]"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-bold text-slate-800 dark:text-slate-100">
                    {b.category}
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      b.pct >= 100
                        ? 'text-rose-600 dark:text-rose-400'
                        : b.pct >= 80
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {b.pct}%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#0E1525]">
                  <div
                    className={`h-full rounded-full ${
                      b.pct >= 100
                        ? 'bg-rose-500'
                        : b.pct >= 80
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, b.pct)}%` }}
                  />
                </div>
                <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {maskMoney(b.spent, state.currency)} / {maskMoney(b.limit, state.currency)}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 1-Tap Quick Templates Compact Strip */}
      {(onRunQuickTemplate || onOpenRecurringModal) &&
        (state.quickTemplates?.length ?? 0) > 0 && (
          <section className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800/80 dark:bg-[#0E1525]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <Zap className="h-3.5 w-3.5 text-amber-500" />
                <span>Plantillas rápidas (1 toque)</span>
              </div>
              {onOpenRecurringModal && (
                <button
                  type="button"
                  onClick={() => onOpenRecurringModal('templates')}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Gestionar
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {(state.quickTemplates ?? []).map((tpl) => {
                const tplCurr =
                  tpl.currency ??
                  (tpl.accountId
                    ? state.accounts.find((a) => a.id === tpl.accountId)?.currency
                    : undefined) ??
                  state.currency;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onRunQuickTemplate?.(tpl)}
                    className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-indigo-400 hover:bg-indigo-50/60 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-100"
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        tpl.type === 'income' ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                    <span className="whitespace-nowrap">{tpl.name}</span>
                    <span className="font-mono text-[11px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
                      {tpl.type === 'income' ? '+' : '-'}
                      {maskMoney(tpl.amount, tplCurr)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

      {onOpenWeeklyReport && isMondayReportDue && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 px-5 py-4 dark:border-indigo-900/50 dark:bg-indigo-950/30">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <FileText className="h-5 w-5" />
            </span>
            <div>
              <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Reporte semanal del lunes listo
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Resumen cerrado de tus cuentas, patrimonio neto y movimientos de la semana
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenWeeklyReport}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 whitespace-nowrap dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            <span>Ver y enviar reporte</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </section>
      )}

      {/* 4 Modern KPI Cards with Compact Mobile Density */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all hover:border-emerald-300 sm:rounded-3xl sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525] dark:hover:border-emerald-700"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-500 sm:text-sm dark:text-slate-400">
              Ingresos
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 sm:h-10 sm:w-10 sm:rounded-2xl dark:bg-emerald-950/50 dark:text-emerald-400">
              <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
          </div>
          <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-emerald-600 sm:mt-2 sm:text-2xl dark:text-emerald-400">
            {maskMoney(periodStats.income, state.currency)}
          </div>
          <div className="mt-0.5 text-[11px] font-medium text-slate-400 sm:mt-1 sm:text-xs">{rangeLabel}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all hover:border-rose-300 sm:rounded-3xl sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525] dark:hover:border-rose-700"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-500 sm:text-sm dark:text-slate-400">
              Gastos
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 sm:h-10 sm:w-10 sm:rounded-2xl dark:bg-rose-950/50 dark:text-rose-400">
              <TrendingDown className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
          </div>
          <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-rose-600 sm:mt-2 sm:text-2xl dark:text-rose-400">
            {maskMoney(periodStats.expense, state.currency)}
          </div>
          <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 sm:mt-1 sm:text-xs">
            <span>{periodOperationalTransactions.length} movs</span>
            <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('analytics')}
          className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all hover:border-indigo-300 sm:rounded-3xl sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525] dark:hover:border-indigo-700"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-500 sm:text-sm dark:text-slate-400">
              Balance neto
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 sm:h-10 sm:w-10 sm:rounded-2xl dark:bg-indigo-950/60 dark:text-indigo-400">
              <Scale className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
          </div>
          <div
            className={`mt-1.5 font-mono text-lg font-bold tabular-nums sm:mt-2 sm:text-2xl ${
              periodStats.net >= 0
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {maskMoney(periodStats.net, state.currency)}
          </div>
          <div className="mt-0.5 text-[11px] font-medium text-slate-400 sm:mt-1 sm:text-xs">
            Excedente del rango
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('alerts')}
          className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all hover:border-amber-300 sm:rounded-3xl sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525] dark:hover:border-amber-700"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-500 sm:text-sm dark:text-slate-400">
              Por pagar
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 sm:h-10 sm:w-10 sm:rounded-2xl dark:bg-amber-950/50 dark:text-amber-400">
              <CalendarClock className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
          </div>
          <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 sm:mt-2 sm:text-2xl dark:text-white">
            {maskMoney(upcomingPayablesTotal, state.currency)}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-amber-600 sm:mt-1 sm:text-xs dark:text-amber-400">
            {upcomingSchedule.length} préstamos · {alerts.length} alertas
          </div>
        </button>
      </section>

      {/* Balance del Día / Cierre Diario + Buscador Rápido */}
      <section className="grid grid-cols-1 gap-3.5 sm:gap-4 xl:grid-cols-12">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5 xl:col-span-7 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 sm:h-10 sm:w-10 dark:bg-indigo-950/60 dark:text-indigo-400">
                <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  Cierre de Hoy · {formatDateShort(todayISO)}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {dailyClosing.movementsCountToday} movimiento
                  {dailyClosing.movementsCountToday === 1 ? '' : 's'} hoy · Suscr./mes{' '}
                  {maskMoney(monthlySubsTotal, state.currency)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyDailyClosing}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:border-indigo-400 sm:h-10 sm:px-3.5 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
            >
              {copiedClosing ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Copy className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              )}
              <span>{copiedClosing ? 'Copiado' : 'Copiar cierre'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
            <div className="rounded-2xl bg-emerald-50/70 px-3 py-2 dark:bg-emerald-950/25">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                Entró hoy
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-700 sm:text-base dark:text-emerald-400">
                +{maskMoney(dailyClosing.incomeToday, state.currency)}
              </div>
            </div>
            <div className="rounded-2xl bg-rose-50/70 px-3 py-2 dark:bg-rose-950/25">
              <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                Salió hoy
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-rose-700 sm:text-base dark:text-rose-400">
                -{maskMoney(dailyClosing.expenseToday, state.currency)}
              </div>
            </div>
            <div className="rounded-2xl bg-indigo-50/70 px-3 py-2 dark:bg-indigo-950/30">
              <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                Cobros hoy
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-indigo-700 sm:text-base dark:text-indigo-300">
                +{maskMoney(dailyClosing.loanCollectionsToday, state.currency)}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-100/80 px-3 py-2 dark:bg-[#151F34]">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Neto del día
              </div>
              <div
                className={`mt-0.5 font-mono text-sm font-bold tabular-nums sm:text-base ${
                  dailyClosing.netToday >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {dailyClosing.netToday >= 0 ? '+' : ''}
                {maskMoney(dailyClosing.netToday, state.currency)}
              </div>
            </div>
          </div>
        </div>

        {/* Metas de Ahorro Strip + Quick Search */}
        <div className="flex flex-col justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-5 xl:col-span-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                <PiggyBank className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>Metas de Ahorro ({(state.goals ?? []).length})</span>
              </span>
              <button
                type="button"
                onClick={() => onNavigate('accounts')}
                className="text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                {(state.goals ?? []).length > 0 ? 'Gestionar metas' : 'Crear meta'}
              </button>
            </div>

            {(state.goals ?? []).length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aparta fondos para emergencias, compras o capital desde Cuentas.
              </p>
            ) : (
              <div className="space-y-2">
                {(state.goals ?? []).slice(0, 2).map((g) => {
                  const pct = Math.min(
                    100,
                    Math.round((g.currentAmount / Math.max(1, g.targetAmount)) * 100)
                  );
                  return (
                    <div key={g.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                          {g.name}
                        </span>
                        <span className="font-mono font-bold tabular-nums text-slate-600 dark:text-slate-300">
                          {maskMoney(g.currentAmount, state.currency)} /{' '}
                          {maskMoney(g.targetAmount, state.currency)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: g.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="relative pt-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="Buscar movimiento, etiqueta o deudor..."
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
            />
          </div>
        </div>
      </section>

      {/* Evolución del Patrimonio Neto (Colapsable) */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <TrendingUp className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                Evolución del Patrimonio Neto
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cuentas + Por cobrar − Por pagar ({rangeLabel})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-bold text-indigo-600 hover:border-indigo-300 dark:border-slate-700 dark:text-indigo-400"
            >
              <span>Más gráficos</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsedNetWorth((c) => !c)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label={
                collapsedNetWorth
                  ? 'Mostrar evolución del patrimonio'
                  : 'Ocultar evolución del patrimonio'
              }
            >
              {collapsedNetWorth ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
        {!collapsedNetWorth && (
          <div className="mt-3">
            <NetWorthEvolutionChart
              data={netWorthSeries}
              currency={state.currency}
              compact
            />
          </div>
        )}
      </section>

      {/* Centerpiece Large Charts (Colapsable en modo compacto) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Gráficos de distribución y flujo
          </span>
          <button
            type="button"
            onClick={() => setCollapsedCharts((c) => !c)}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-300"
          >
            {collapsedCharts ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Mostrar gráficos</span>
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Ocultar gráficos</span>
              </>
            )}
          </button>
        </div>

        {!collapsedCharts && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-6 xl:col-span-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                    <PieChart className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                      {donutMode === 'expense'
                        ? 'Gastos por categoría'
                        : 'Ingresos por categoría'}
                    </h2>
                    <p className="text-xs font-medium text-slate-500 sm:text-sm dark:text-slate-400">
                      {rangeLabel}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-[#151F34]">
                  <button
                    type="button"
                    onClick={() => setDonutMode('expense')}
                    className={`h-9 rounded-xl px-3.5 text-xs font-bold transition-colors whitespace-nowrap sm:text-sm ${
                      donutMode === 'expense'
                        ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Gastos
                  </button>
                  <button
                    type="button"
                    onClick={() => setDonutMode('income')}
                    className={`h-9 rounded-xl px-3.5 text-xs font-bold transition-colors whitespace-nowrap sm:text-sm ${
                      donutMode === 'income'
                        ? 'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Ingresos
                  </button>
                </div>
              </div>
              <CategoryDonutChart
                slices={categorySlices}
                currency={state.currency}
                customCategories={state.customCategories}
                centerLabel={
                  donutMode === 'expense' ? 'Total gastado' : 'Total ingresado'
                }
                emptyText={
                  donutMode === 'expense'
                    ? 'Sin gastos registrados en el período.'
                    : 'Sin ingresos registrados en el período.'
                }
              />
            </div>

            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-6 xl:col-span-7 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                    <BarChart3 className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                      Ingresos vs. gastos
                    </h2>
                    <p className="text-xs font-medium text-slate-500 sm:text-sm dark:text-slate-400">
                      {rangeLabel} · {rangeChartInfo.granularityLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-bold text-indigo-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 sm:text-sm dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-950/30"
                >
                  <span>Ver reporte</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              <MonthlyCashflowChart
                data={rangeChartInfo.data}
                currency={state.currency}
                tall
              />
            </div>
          </div>
        )}
      </section>

      {/* Date-Grouped Period Movements + Upcoming Loan Commitments */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-6 lg:col-span-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-[#151F34] dark:text-slate-200">
                <Receipt className="h-5 w-5" />
              </span>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Movimientos ({filteredPeriodMovements.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 sm:text-sm dark:border-slate-700 dark:text-slate-200"
            >
              <span>Ver todos</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {groupedRecentMovements.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">
              No hay movimientos registrados para {rangeLabel}.
            </p>
          ) : (
            <div className="space-y-4">
              {groupedRecentMovements.map((group) => (
                <div
                  key={group.date}
                  className="rounded-2xl border border-slate-200/70 bg-slate-50/50 p-2.5 sm:p-3.5 dark:border-slate-800/80 dark:bg-[#141D31]"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-slate-200/70 px-1 pb-2 dark:border-slate-800">
                    <span className="font-display text-xs font-bold uppercase tracking-wide text-slate-500 sm:text-sm dark:text-slate-400">
                      {group.date === todayISO
                        ? `Hoy · ${formatDateShort(group.date)}`
                        : formatDateShort(group.date)}
                    </span>
                    <div className="flex items-center gap-3 font-mono text-xs font-bold tabular-nums sm:text-sm">
                      {group.income > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          +{maskMoney(group.income, state.currency)}
                        </span>
                      )}
                      {group.expense > 0 && (
                        <span className="text-rose-600 dark:text-rose-400">
                          -{maskMoney(group.expense, state.currency)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {group.items.map((tx) => {
                      const isInc = tx.type === 'income';
                      const isTrf = Boolean(tx.isTransfer);
                      const txCurr = getTransactionCurrency(
                        tx,
                        state.accounts,
                        state.currency
                      );
                      const accName = tx.accountId
                        ? accountNameById.get(tx.accountId)
                        : undefined;
                      const destName = tx.transferAccountId
                        ? accountNameById.get(tx.transferAccountId)
                        : undefined;
                      const visual = getCategoryVisual(
                        tx.category,
                        0,
                        state.customCategories
                      );
                      const CatIcon = visual.icon;

                      return (
                        <div
                          key={tx.id}
                          className="rounded-xl bg-white p-3 shadow-xs dark:bg-[#0E1525]"
                        >
                          <div className="flex items-start justify-between gap-2.5 sm:items-center">
                            <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                              <span
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-xs sm:h-11 sm:w-11 ${
                                  isTrf ? 'bg-sky-600' : ''
                                }`}
                                style={isTrf ? undefined : { backgroundColor: visual.color }}
                              >
                                {isTrf ? (
                                  <ArrowLeftRight className="h-5 w-5" />
                                ) : (
                                  <CatIcon className="h-5 w-5" />
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="line-clamp-2 font-display text-sm font-bold leading-snug text-slate-900 sm:text-base dark:text-white">
                                  {tx.description}
                                </div>
                                <div className="mt-0.5 truncate text-xs font-medium text-slate-500 sm:text-sm dark:text-slate-400">
                                  {isTrf && accName && destName
                                    ? `Transferencia · ${accName} → ${destName}`
                                    : `${tx.category}${accName ? ` · ${accName}` : ''}`}
                                </div>
                                {tx.tags && tx.tags.length > 0 && (
                                  <div className="mt-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                    {tx.tags.map((t) => `#${t}`).join(' · ')}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <div
                                className={`font-mono text-sm font-bold tabular-nums sm:text-base ${
                                  isTrf
                                    ? 'text-sky-600 dark:text-sky-400'
                                    : isInc
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                {isTrf ? '' : isInc ? '+' : '-'}
                                {maskMoney(tx.amount, txCurr)}
                              </div>
                              {onEditTransaction && !isTrf && (
                                <button
                                  type="button"
                                  onClick={() => onEditTransaction(tx)}
                                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
                                  title="Editar movimiento"
                                  aria-label="Editar movimiento"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-6 lg:col-span-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                <Landmark className="h-5 w-5" />
              </span>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Próximos cobros y pagos ({filteredUpcomingSchedule.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('loans')}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 sm:text-sm dark:border-slate-700 dark:text-slate-200"
            >
              <span>Ver cartera</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {filteredUpcomingSchedule.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-sm text-slate-400">
              No hay préstamos próximos en este horizonte.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredUpcomingSchedule
                .slice(0, 6)
                .map(({ loan, installment, daysDiff, amountLeft }) => {
                  const isOverdue = daysDiff < 0;
                  const isGranted = loan.direction === 'granted';
                  const loanCurr = getLoanCurrency(loan, state.currency);
                  return (
                    <div
                      key={installment.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-[#141D31]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                          {loan.title}
                        </div>
                        <div className="mt-0.5 text-xs font-medium text-slate-500 sm:text-sm dark:text-slate-400">
                          {isGranted ? 'Por cobrar' : 'Por pagar'} ·{' '}
                          <span
                            className={
                              isOverdue
                                ? 'font-bold text-rose-600 dark:text-rose-400'
                                : daysDiff <= 3
                                ? 'font-bold text-amber-600 dark:text-amber-400'
                                : ''
                            }
                          >
                            {isOverdue
                              ? `Vencido (${Math.abs(daysDiff)}d)`
                              : formatDateShort(installment.dueDate)}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span
                          className={`font-mono text-base font-bold tabular-nums sm:text-lg ${
                            isGranted
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {isGranted ? '+' : '-'}
                          {maskMoney(amountLeft, loanCurr)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenPaymentModal(loan, installment)}
                          className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white transition-colors hover:bg-indigo-700 sm:text-sm dark:bg-indigo-500 dark:hover:bg-indigo-600"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>{isGranted ? 'Cobrar' : 'Pagar'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
