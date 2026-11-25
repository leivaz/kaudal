import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  CalendarDays,
  Check,
  Coins,
  Copy,
  Download,
  FileText,
  Flame,
  Gauge,
  Hash,
  MessageCircle,
  Percent,
  PieChart,
  Printer,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { FinanceState, Transaction } from '../types/finance';
import {
  buildInterestVsPrincipalSummary,
  buildNetWorthHistory,
  buildTopDebtorsSummary,
  buildWeekdaySpendSummary,
  computeLiquidBalance,
  convertCurrency,
  diffDays,
  exportToCSV,
  formatDateShort,
  getAccountBalanceInBase,
  getAccountCurrency,
  getLoanCurrency,
  getLoanMetrics,
  getMonthlyEquivalent,
  getTodayISO,
  getTopExpenses,
  getTransactionCurrency,
  getTxAmountInBase,
  roundMoney,
} from '../utils/financeMath';
import {
  buildCashflowProjection,
  buildCounterpartyStatements,
  buildMoneyFlowSankey,
  buildMonthlyBurnupPace,
  buildPeriodComparison,
  buildReceivablesAgingSummary,
  buildRule503020Summary,
  buildSmallExpensesReport,
  buildSpendHeatmap,
  buildTagBreakdown,
  exportReceivablesAgingCSV,
  formatCounterpartyStatementText,
} from '../utils/analyticsInsights';
import {
  DateRangePreset,
  describeDateRange,
  formatDayMonth,
  getMonthBounds,
  resolveDateBounds,
  shiftISODays,
} from '../utils/dateRange';
import {
  AccountsDistributionChart,
  CashflowProjectionChart,
  CategoryDonutChart,
  InterestVsPrincipalChart,
  MoneyFlowSankeyChart,
  MonthlyBurnupChart,
  MonthlyCashflowChart,
  MonthlyFlowDatum,
  NetWorthEvolutionChart,
  PeriodCategoryComparisonChart,
  SpendHeatmapCalendar,
  TopDebtorsBarChart,
  WeekdaySpendChart,
} from './Charts';
import { DateRangeBar } from './DateRangeBar';
import { getCategoryVisual } from '../utils/categoryVisuals';
import { usePrivacy } from '../context/PrivacyContext';

export type AnalyticsTab = 'stats' | 'statements';

const COLORS = ['#4F46E5', '#10B981', '#F59E0B', '#0EA5E9', '#F43F5E', '#64748B'];

export const ReportsAnalyticsView: React.FC<{
  state: FinanceState;
  initialTab?: AnalyticsTab;
}> = ({ state, initialTab = 'stats' }) => {
  const todayISO = getTodayISO();
  const { maskMoney } = usePrivacy();
  const monthBounds = useMemo(
    () => getMonthBounds(todayISO.slice(0, 7)),
    [todayISO]
  );

  const [tab, setTab] = useState<AnalyticsTab>(initialTab);
  const [preset, setPreset] = useState<DateRangePreset>('month');
  const [customFrom, setCustomFrom] = useState(monthBounds.start);
  const [customTo, setCustomTo] = useState(monthBounds.end);
  const [donutMode, setDonutMode] = useState<'expense' | 'income'>('expense');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [projectionDays, setProjectionDays] = useState<30 | 60>(30);
  const [focusMonthISO, setFocusMonthISO] = useState<string>(() =>
    todayISO.slice(0, 7)
  );
  const [antThreshold, setAntThreshold] = useState<number>(() =>
    state.currency === 'NIO' ? 350 : 15
  );
  const [selectedCounterpartyKey, setSelectedCounterpartyKey] = useState<string>('');
  const [copiedStatementKey, setCopiedStatementKey] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const selectedAccount = useMemo(
    () =>
      accountFilter !== 'all'
        ? state.accounts.find((a) => a.id === accountFilter)
        : undefined,
    [accountFilter, state.accounts]
  );

  const displayCurrency = selectedAccount
    ? getAccountCurrency(selectedAccount, state.currency)
    : state.currency;

  const liquidCash = useMemo(() => computeLiquidBalance(state), [state]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of state.accounts) map.set(a.id, a.name);
    return map;
  }, [state.accounts]);

  const { fromDate, toDate, isAll } = useMemo(
    () => resolveDateBounds(preset, customFrom, customTo, todayISO),
    [preset, customFrom, customTo, todayISO]
  );

  const rangeLabel = useMemo(
    () => describeDateRange(preset, fromDate, toDate),
    [preset, fromDate, toDate]
  );

  const txAmountInDisplay = (tx: Transaction) => {
    if (selectedAccount) {
      const txCurr = getTransactionCurrency(tx, state.accounts, state.currency);
      return convertCurrency(
        tx.amount,
        txCurr,
        displayCurrency,
        state.exchangeRates
      );
    }
    return getTxAmountInBase(tx, state.accounts, state.currency, state.exchangeRates);
  };

  // All period transactions (including transfers for single-account ledger)
  const periodAllTransactions = useMemo(() => {
    return state.transactions
      .filter((tx) => {
        if (accountFilter !== 'all' && tx.accountId !== accountFilter) return false;
        if (isAll) return true;
        return tx.date >= fromDate && tx.date <= toDate;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.transactions, accountFilter, isAll, fromDate, toDate]);

  // Operational period transactions (exclude inter-account transfers)
  const periodTransactions = useMemo(
    () => periodAllTransactions.filter((tx) => !tx.isTransfer),
    [periodAllTransactions]
  );

  // Converted shadow copy for weekday spend / top expenses helpers
  const periodOpsNormalized = useMemo(
    () =>
      periodTransactions.map((tx) => ({
        ...tx,
        amount: txAmountInDisplay(tx),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [periodTransactions, displayCurrency, state.exchangeRates, selectedAccount]
  );

  // Single-account transfer summary in displayCurrency
  const accountStatementSummary = useMemo(() => {
    if (!selectedAccount) return null;
    let opIncome = 0;
    let opExpense = 0;
    let transfersIn = 0;
    let transfersOut = 0;
    for (const tx of periodAllTransactions) {
      const amt = txAmountInDisplay(tx);
      if (tx.isTransfer) {
        if (tx.type === 'income') transfersIn += amt;
        else transfersOut += amt;
      } else {
        if (tx.type === 'income') opIncome += amt;
        else opExpense += amt;
      }
    }
    return {
      opIncome: roundMoney(opIncome),
      opExpense: roundMoney(opExpense),
      transfersIn: roundMoney(transfersIn),
      transfersOut: roundMoney(transfersOut),
      netChange: roundMoney(opIncome - opExpense + transfersIn - transfersOut),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAccount, periodAllTransactions, displayCurrency, state.exchangeRates]);

  const periodStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    const expMap = new Map<string, number>();
    const incMap = new Map<string, number>();

    for (const tx of periodOpsNormalized) {
      if (tx.type === 'income') {
        income += tx.amount;
        incMap.set(tx.category, (incMap.get(tx.category) ?? 0) + tx.amount);
      } else {
        expense += tx.amount;
        expMap.set(tx.category, (expMap.get(tx.category) ?? 0) + tx.amount);
      }
    }

    const net = roundMoney(income - expense);
    const savingsRatePct = income > 0 ? (net / income) * 100 : 0;

    const expenseSlices = Array.from(expMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({
        label,
        value: roundMoney(value),
        color:
          getCategoryVisual(label, i, state.customCategories).color ||
          COLORS[i % COLORS.length],
      }));
    const incomeSlices = Array.from(incMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({
        label,
        value: roundMoney(value),
        color:
          getCategoryVisual(label, i, state.customCategories).color ||
          COLORS[i % COLORS.length],
      }));

    return {
      income: roundMoney(income),
      expense: roundMoney(expense),
      net,
      savingsRatePct,
      expenseSlices,
      incomeSlices,
    };
  }, [periodOpsNormalized, state.customCategories]);

  const periodComparison = useMemo(() => {
    if (isAll) return null;
    return buildPeriodComparison({
      state,
      fromDate,
      toDate,
      accountIdFilter: accountFilter,
    });
  }, [isAll, state, fromDate, toDate, accountFilter]);

  const cashflowProjection = useMemo(
    () =>
      buildCashflowProjection({
        state,
        days: projectionDays,
        todayISO,
        accountIdFilter: accountFilter,
      }),
    [state, projectionDays, todayISO, accountFilter]
  );

  const receivablesAging = useMemo(
    () =>
      buildReceivablesAgingSummary(
        state.loans,
        todayISO,
        state.currency,
        state.exchangeRates
      ),
    [state.loans, todayISO, state.currency, state.exchangeRates]
  );

  const tagBreakdown = useMemo(
    () =>
      buildTagBreakdown({
        transactions: periodTransactions,
        loans: selectedAccount ? [] : state.loans,
        state,
      }),
    [periodTransactions, selectedAccount, state]
  );

  const counterpartyStatements = useMemo(
    () =>
      buildCounterpartyStatements(
        state.loans,
        todayISO,
        state.currency,
        state.exchangeRates
      ),
    [state.loans, todayISO, state.currency, state.exchangeRates]
  );

  const activeCounterparty = useMemo(() => {
    if (counterpartyStatements.length === 0) return null;
    return (
      counterpartyStatements.find(
        (c) => c.counterpartyKey === selectedCounterpartyKey
      ) ?? counterpartyStatements[0]
    );
  }, [counterpartyStatements, selectedCounterpartyKey]);

  const netWorthHistory = useMemo(() => {
    if (isAll) {
      const sixMonthsAgo = shiftISODays(todayISO, -180);
      return buildNetWorthHistory(state, todayISO, sixMonthsAgo, todayISO);
    }
    return buildNetWorthHistory(state, todayISO, fromDate, toDate);
  }, [state, todayISO, isAll, fromDate, toDate]);

  const weekdaySpend = useMemo(
    () => buildWeekdaySpendSummary(periodOpsNormalized),
    [periodOpsNormalized]
  );

  const topExpenses = useMemo(
    () => getTopExpenses(periodOpsNormalized, 5),
    [periodOpsNormalized]
  );

  const monthlyBurnup = useMemo(
    () =>
      buildMonthlyBurnupPace({
        state,
        monthISO: focusMonthISO,
        todayISO,
        accountIdFilter: accountFilter,
      }),
    [state, focusMonthISO, todayISO, accountFilter]
  );

  const spendHeatmap = useMemo(
    () =>
      buildSpendHeatmap({
        state,
        monthISO: focusMonthISO,
        todayISO,
        accountIdFilter: accountFilter,
      }),
    [state, focusMonthISO, todayISO, accountFilter]
  );

  const rule503020 = useMemo(
    () =>
      buildRule503020Summary({
        transactions: periodOpsNormalized,
        displayCurrency,
        customCategories: state.customCategories,
      }),
    [periodOpsNormalized, displayCurrency, state.customCategories]
  );

  const sankeyFlow = useMemo(
    () =>
      buildMoneyFlowSankey({
        transactions: periodOpsNormalized,
        displayCurrency,
        customCategories: state.customCategories,
      }),
    [periodOpsNormalized, displayCurrency, state.customCategories]
  );

  const antExpenses = useMemo(() => {
    const spanDays = isAll
      ? 180
      : Math.max(1, diffDays(fromDate, toDate) + 1);
    return buildSmallExpensesReport({
      transactions: periodOpsNormalized,
      threshold: Math.max(1, antThreshold),
      spanDays,
      displayCurrency,
    });
  }, [periodOpsNormalized, antThreshold, isAll, fromDate, toDate, displayCurrency]);

  const antPresetValues = useMemo(() => {
    if (displayCurrency === 'NIO') {
      return [200, 350, 700];
    }
    return [10, 15, 25];
  }, [displayCurrency]);

  const accountsDist = useMemo(() => {
    return state.accounts.map((acc) => {
      const monthlySubs = state.subscriptions
        .filter((s) => s.status === 'active' && s.accountId === acc.id)
        .reduce(
          (sum, s) => sum + getMonthlyEquivalent(s.amount, s.cycle),
          0
        );
      return {
        id: acc.id,
        name: acc.name,
        balance: getAccountBalanceInBase(acc, state.currency, state.exchangeRates),
        color: acc.accentColor,
        monthlySubs: roundMoney(monthlySubs),
      };
    });
  }, [state.accounts, state.subscriptions, state.currency, state.exchangeRates]);

  const topDebtors = useMemo(
    () => buildTopDebtorsSummary(state.loans, todayISO),
    [state.loans, todayISO]
  );

  const interestSummary = useMemo(
    () => buildInterestVsPrincipalSummary(state.loans),
    [state.loans]
  );

  const flowChartData = useMemo(() => {
    const relevantTxs = state.transactions.filter(
      (tx) => !tx.isTransfer && (accountFilter === 'all' || tx.accountId === accountFilter)
    );

    if (isAll) {
      const [y, m] = todayISO.split('-').map(Number);
      const months: MonthlyFlowDatum[] = [];
      for (let offset = -5; offset <= 0; offset++) {
        const d = new Date(y, m - 1 + offset, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
          2,
          '0'
        )}`;
        const label = d.toLocaleDateString('es-ES', { month: 'short' });
        let income = 0;
        let operatingExpense = 0;
        let loanPayment = 0;

        for (const tx of relevantTxs) {
          if (!tx.date.startsWith(ym)) continue;
          const amt = txAmountInDisplay(tx);
          if (tx.type === 'income') income += amt;
          else if (tx.category === 'Pago de Préstamos' || tx.loanId)
            loanPayment += amt;
          else operatingExpense += amt;
        }
        months.push({
          monthKey: ym,
          label: label.charAt(0).toUpperCase() + label.slice(1),
          income: roundMoney(income),
          operatingExpense: roundMoney(operatingExpense),
          loanPayment: roundMoney(loanPayment),
          net: roundMoney(income - operatingExpense - loanPayment),
        });
      }
      return { data: months, subtitle: 'Últimos 6 meses · Vista mensual' };
    }

    const spanDays = Math.max(1, diffDays(fromDate, toDate) + 1);
    const buckets: MonthlyFlowDatum[] = [];

    if (spanDays <= 14) {
      for (let i = 0; i < spanDays; i++) {
        const dayISO = shiftISODays(fromDate, i);
        let income = 0;
        let operatingExpense = 0;
        let loanPayment = 0;
        for (const tx of periodOpsNormalized) {
          if (tx.date !== dayISO) continue;
          if (tx.type === 'income') income += tx.amount;
          else if (tx.category === 'Pago de Préstamos' || tx.loanId)
            loanPayment += tx.amount;
          else operatingExpense += tx.amount;
        }
        buckets.push({
          monthKey: dayISO,
          label: formatDayMonth(dayISO),
          income: roundMoney(income),
          operatingExpense: roundMoney(operatingExpense),
          loanPayment: roundMoney(loanPayment),
          net: roundMoney(income - operatingExpense - loanPayment),
        });
      }
      return {
        data: buckets,
        subtitle: `${rangeLabel} · ${spanDays === 1 ? 'Detalle del día' : 'Vista diaria'}`,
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
        for (const tx of periodOpsNormalized) {
          if (tx.date < cursor || tx.date > bucketEnd) continue;
          if (tx.type === 'income') income += tx.amount;
          else if (tx.category === 'Pago de Préstamos' || tx.loanId)
            loanPayment += tx.amount;
          else operatingExpense += tx.amount;
        }
        buckets.push({
          monthKey: `${cursor}-${idx}`,
          label: `${cursor.slice(8, 10)}–${formatDayMonth(bucketEnd)}`,
          income: roundMoney(income),
          operatingExpense: roundMoney(operatingExpense),
          loanPayment: roundMoney(loanPayment),
          net: roundMoney(income - operatingExpense - loanPayment),
        });
        cursor = shiftISODays(bucketEnd, 1);
        idx++;
      }
      return { data: buckets, subtitle: `${rangeLabel} · Vista semanal` };
    }

    const [sy, sm] = fromDate.split('-').map(Number);
    const [ey, em] = toDate.split('-').map(Number);
    const count = Math.min(12, Math.max(1, (ey - sy) * 12 + (em - sm) + 1));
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
      for (const tx of periodOpsNormalized) {
        if (!tx.date.startsWith(ym)) continue;
        if (tx.type === 'income') income += tx.amount;
        else if (tx.category === 'Pago de Préstamos' || tx.loanId)
          loanPayment += tx.amount;
        else operatingExpense += tx.amount;
      }
      buckets.push({
        monthKey: ym,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        income: roundMoney(income),
        operatingExpense: roundMoney(operatingExpense),
        loanPayment: roundMoney(loanPayment),
        net: roundMoney(income - operatingExpense - loanPayment),
      });
    }
    return { data: buckets, subtitle: `${rangeLabel} · Vista mensual` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isAll,
    todayISO,
    fromDate,
    toDate,
    rangeLabel,
    state.transactions,
    accountFilter,
    periodOpsNormalized,
    displayCurrency,
  ]);

  // Global 6-month structural ratios & debt portfolio
  const stats = useMemo(() => {
    const [y, m] = todayISO.split('-').map(Number);
    let totalIncome6m = 0;
    let totalExp6m = 0;

    for (let offset = -5; offset <= 0; offset++) {
      const d = new Date(y, m - 1 + offset, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}`;
      for (const tx of state.transactions) {
        if (tx.isTransfer || !tx.date.startsWith(ym)) continue;
        if (accountFilter !== 'all' && tx.accountId !== accountFilter) continue;
        const amt = txAmountInDisplay(tx);
        if (tx.type === 'income') totalIncome6m += amt;
        else totalExp6m += amt;
      }
    }

    const avgMonthlyIncome = totalIncome6m / 6;
    const avgMonthlyExpense = totalExp6m / 6;

    let totalDebtBalance = 0;
    let weightedRateSum = 0;
    let monthlyDebtService = 0;
    let totalReceivable = 0;

    const debtSlices: { label: string; value: number; color: string }[] = [];
    let cIdx = 0;

    for (const loan of state.loans) {
      const loanCurr = getLoanCurrency(loan, state.currency);
      const lm = getLoanMetrics(loan, todayISO);
      const remBase = convertCurrency(
        lm.remainingPrincipal,
        loanCurr,
        state.currency,
        state.exchangeRates
      );
      if (loan.direction === 'received' && remBase > 0) {
        totalDebtBalance += remBase;
        weightedRateSum += remBase * loan.annualInterestRate;
        const pmtBase = convertCurrency(
          lm.nextDue?.totalAmount ?? 0,
          loanCurr,
          state.currency,
          state.exchangeRates
        );
        monthlyDebtService +=
          loan.frequency === 'monthly'
            ? pmtBase
            : loan.frequency === 'biweekly'
            ? pmtBase * 2.166
            : pmtBase * 4.333;
        debtSlices.push({
          label: loan.title,
          value: remBase,
          color: COLORS[cIdx % COLORS.length],
        });
        cIdx++;
      } else if (loan.direction === 'granted' && remBase > 0) {
        totalReceivable += remBase;
      }
    }

    const wacd = totalDebtBalance > 0 ? weightedRateSum / totalDebtBalance : 0;
    const dtiPct =
      avgMonthlyIncome > 0 ? (monthlyDebtService / avgMonthlyIncome) * 100 : 0;
    const runwayCash = selectedAccount ? selectedAccount.balance : liquidCash;
    const runwayMonths =
      avgMonthlyExpense > 0 ? runwayCash / avgMonthlyExpense : 0;

    return {
      avgMonthlyIncome: roundMoney(avgMonthlyIncome),
      avgMonthlyExpense: roundMoney(avgMonthlyExpense),
      totalDebtBalance: roundMoney(totalDebtBalance),
      totalReceivable: roundMoney(totalReceivable),
      wacd,
      dtiPct,
      runwayMonths,
      debtSlices,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.transactions,
    state.loans,
    state.currency,
    state.exchangeRates,
    liquidCash,
    todayISO,
    accountFilter,
    selectedAccount,
  ]);

  const handleExportFullReportCSV = () => {
    if (selectedAccount && accountStatementSummary) {
      const rows: (string | number)[][] = [
        ['ESTADO DE CUENTA INDIVIDUAL', selectedAccount.name, displayCurrency],
        ['Periodo', rangeLabel],
        ['Fecha de corte', todayISO],
        ['Saldo actual', selectedAccount.balance.toFixed(2)],
        ['Ingresos operativos', accountStatementSummary.opIncome.toFixed(2)],
        ['Gastos operativos', accountStatementSummary.opExpense.toFixed(2)],
        ['Transferencias entrantes', accountStatementSummary.transfersIn.toFixed(2)],
        ['Transferencias salientes', accountStatementSummary.transfersOut.toFixed(2)],
        ['Flujo neto del periodo', accountStatementSummary.netChange.toFixed(2)],
        [],
        ['FECHA', 'DESCRIPCIÓN', 'CATEGORÍA', 'TIPO', 'MONTO', 'MONEDA'],
        ...periodAllTransactions.map((tx) => [
          tx.date,
          tx.description,
          tx.isTransfer ? 'Transferencia entre cuentas' : tx.category,
          tx.isTransfer
            ? tx.type === 'income'
              ? 'Transferencia entrada'
              : 'Transferencia salida'
            : tx.type === 'income'
            ? 'Ingreso'
            : 'Gasto',
          tx.amount.toFixed(2),
          getTransactionCurrency(tx, state.accounts, state.currency),
        ]),
      ];
      exportToCSV(
        `kaudal-estado-cuenta-${selectedAccount.name
          .toLowerCase()
          .replace(/\s+/g, '-')}-${todayISO}.csv`,
        rows
      );
      return;
    }

    const rows: (string | number)[][] = [
      ['Métrica Financiera', 'Valor'],
      ['Periodo', rangeLabel],
      ['Fecha de corte', todayISO],
      ['Moneda base', state.currency],
      ['Ingresos del periodo', periodStats.income.toFixed(2)],
      ['Gastos del periodo', periodStats.expense.toFixed(2)],
      ['Balance del periodo', periodStats.net.toFixed(2)],
      ['Liquidez Disponible', liquidCash.toFixed(2)],
      ['Deuda Total por Pagar', stats.totalDebtBalance.toFixed(2)],
      ['Cartera por Cobrar', stats.totalReceivable.toFixed(2)],
      [
        'Patrimonio Neto',
        (liquidCash + stats.totalReceivable - stats.totalDebtBalance).toFixed(2),
      ],
      ['Ingreso Promedio Mensual (6m)', stats.avgMonthlyIncome.toFixed(2)],
      ['Gasto Promedio Mensual (6m)', stats.avgMonthlyExpense.toFixed(2)],
      ['Tasa de Ahorro del Periodo (%)', periodStats.savingsRatePct.toFixed(2)],
      ['Ratio Carga Deuda / Ingreso (%)', stats.dtiPct.toFixed(2)],
      ['Meses de Supervivencia (Runway)', stats.runwayMonths.toFixed(1)],
    ];
    exportToCSV(`kaudal-estado-financiero-${todayISO}.csv`, rows);
  };

  const handleCopyCounterpartyStatement = async (
    text: string,
    key: string
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStatementKey(key);
      window.setTimeout(() => setCopiedStatementKey(null), 2500);
    } catch {
      // ignore
    }
  };

  const renderDeltaBadge = (
    deltaPct: number | null,
    prevLabel: string,
    invertColors = false
  ) => {
    if (deltaPct === null) return null;
    const isPositive = deltaPct >= 0;
    const good = invertColors ? !isPositive : isPositive;
    return (
      <span
        className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${
          good
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-rose-600 dark:text-rose-400'
        }`}
      >
        {isPositive ? '+' : ''}
        {deltaPct.toFixed(1)}% vs {prevLabel}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Sub-Navigation + Account Scope Filter */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white p-1.5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          {(
            [
              ['stats', 'Estadísticas y Flujo', BarChart3],
              ['statements', 'Estado y PDF', FileText],
            ] as [AnalyticsTab, string, React.ComponentType<{ className?: string }>][]
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex h-11 items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all whitespace-nowrap ${
                tab === id
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 dark:bg-indigo-500'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#151F34] dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-slate-400" />
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            aria-label="Filtrar reportes por cuenta"
            className="h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-100"
          >
            <option value="all">
              Todas las cuentas (Consolidado {state.currency})
            </option>
            {state.accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                Cuenta: {acc.name} ({getAccountCurrency(acc, state.currency)})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Individual Account Banner when filtered */}
      {selectedAccount && accountStatementSummary && (
        <section className="rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/25">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                <Wallet className="h-4 w-4" />
                <span>
                  Estado individual: {selectedAccount.name} ({displayCurrency})
                </span>
              </div>
              <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                Saldo actual: {maskMoney(selectedAccount.balance, displayCurrency)}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  Transf. recibidas
                </div>
                <div className="font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400">
                  +{maskMoney(accountStatementSummary.transfersIn, displayCurrency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  Transf. enviadas
                </div>
                <div className="font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200">
                  -{maskMoney(accountStatementSummary.transfersOut, displayCurrency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  Flujo neto (incl. transf.)
                </div>
                <div
                  className={`font-mono font-bold tabular-nums ${
                    accountStatementSummary.netChange >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {accountStatementSummary.netChange >= 0 ? '+' : ''}
                  {maskMoney(accountStatementSummary.netChange, displayCurrency)}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Date Range Bar for Stats & Statements */}
      <DateRangeBar
        preset={preset}
        fromDate={fromDate}
        toDate={toDate}
        allowAll
        title="Periodo de análisis y reporte"
        onChange={({ preset: nextPreset, customFrom: f, customTo: t }) => {
          setPreset(nextPreset);
          setCustomFrom(f);
          setCustomTo(t);
        }}
      />

      {/* TAB 1: Statistics & Ratios */}
      {tab === 'stats' && (
        <div className="space-y-6">
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Ingresos ({rangeLabel})
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  +{maskMoney(periodStats.income, displayCurrency)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {periodTransactions.filter((t) => t.type === 'income').length} entradas
                </div>
                {periodComparison &&
                  renderDeltaBadge(
                    periodComparison.incomeDeltaPct,
                    periodComparison.prevLabel
                  )}
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                <TrendingUp className="h-5 w-5" />
              </span>
            </div>

            <div className="flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Gastos ({rangeLabel})
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  -{maskMoney(periodStats.expense, displayCurrency)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {periodTransactions.filter((t) => t.type === 'expense').length} salidas
                </div>
                {periodComparison &&
                  renderDeltaBadge(
                    periodComparison.expenseDeltaPct,
                    periodComparison.prevLabel,
                    true
                  )}
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
                <TrendingDown className="h-5 w-5" />
              </span>
            </div>

            <div className="flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Tasa de ahorro del periodo
                </div>
                <div
                  className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                    periodStats.savingsRatePct >= 15
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : periodStats.savingsRatePct >= 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {periodStats.savingsRatePct.toFixed(1)}%
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Meta recomendada: ≥ 20.0%
                </div>
                {periodComparison && (
                  <div className="mt-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                    {periodComparison.savingsRateDeltaPts >= 0 ? '+' : ''}
                    {periodComparison.savingsRateDeltaPts} pts vs {periodComparison.prevLabel}
                  </div>
                )}
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                <Percent className="h-5 w-5" />
              </span>
            </div>

            <div className="flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Autonomía de Caja (Runway)
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {stats.runwayMonths.toFixed(1)} meses
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  DTI: {stats.dtiPct.toFixed(1)}%
                </div>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                <Gauge className="h-5 w-5" />
              </span>
            </div>
          </section>

          {/* Comparativa vs. Período Anterior */}
          {periodComparison && periodComparison.categoryComparisons.length > 0 && (
            <section className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                    <BarChart3 className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Comparativa de Gastos vs. Período Anterior
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {rangeLabel} comparado contra {periodComparison.prevLabel} ({displayCurrency})
                    </p>
                  </div>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Neto previo:{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-200">
                    {maskMoney(periodComparison.netPrev, displayCurrency)}
                  </strong>
                </div>
              </div>
              <PeriodCategoryComparisonChart
                items={periodComparison.categoryComparisons}
                currency={displayCurrency}
                customCategories={state.customCategories}
              />
            </section>
          )}

          {/* Proyección de Flujo de Caja a 30 / 60 días */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
                  <Activity className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Proyección de Liquidez a {projectionDays} Días
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Simula tu saldo combinando cuotas de préstamos, suscripciones y reglas recurrentes.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#151F34]">
                {([30, 60] as const).map((daysOpt) => (
                  <button
                    key={daysOpt}
                    type="button"
                    onClick={() => setProjectionDays(daysOpt)}
                    className={`h-9 rounded-lg px-3.5 text-xs font-bold transition-colors ${
                      projectionDays === daysOpt
                        ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {daysOpt} días
                  </button>
                ))}
              </div>
            </div>

            {cashflowProjection.minBalance < 0 && (
              <div className="mb-4 flex items-center gap-2.5 rounded-2xl border border-rose-200/80 bg-rose-50/80 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/35 dark:text-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>
                  Alerta de liquidez proyectada: tu saldo podría llegar a{' '}
                  <strong className="font-mono">
                    {maskMoney(
                      cashflowProjection.minBalance,
                      cashflowProjection.displayCurrency
                    )}
                  </strong>{' '}
                  el {formatDateShort(cashflowProjection.minBalanceDate)}.
                </span>
              </div>
            )}

            <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Saldo inicial hoy
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                  {maskMoney(
                    cashflowProjection.startBalance,
                    cashflowProjection.displayCurrency
                  )}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Saldo proyectado ({projectionDays}d)
                </div>
                <div
                  className={`mt-1 font-mono text-base font-bold tabular-nums ${
                    cashflowProjection.endBalance >= 0
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {maskMoney(
                    cashflowProjection.endBalance,
                    cashflowProjection.displayCurrency
                  )}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Entradas programadas
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  +
                  {maskMoney(
                    cashflowProjection.totalInflows,
                    cashflowProjection.displayCurrency
                  )}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Salidas programadas
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  -
                  {maskMoney(
                    cashflowProjection.totalOutflows,
                    cashflowProjection.displayCurrency
                  )}
                </div>
              </div>
            </div>

            <CashflowProjectionChart projection={cashflowProjection} />

            {cashflowProjection.events.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="mb-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  Próximos eventos programados ({cashflowProjection.events.length})
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {cashflowProjection.events.slice(0, 6).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-slate-50/60 px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#151F34]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {ev.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateShort(ev.date)}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono font-bold tabular-nums ${
                          ev.direction === 'inflow'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {ev.direction === 'inflow' ? '+' : '-'}
                        {maskMoney(ev.amount, ev.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Chart 1: Net Worth Evolution */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                <TrendingUp className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Evolución del Patrimonio Neto
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Saldo en cuentas + dinero por cobrar - deudas por pagar ({isAll ? 'Últimos 6 meses' : rangeLabel}).
                </p>
              </div>
            </div>
            <NetWorthEvolutionChart
              data={netWorthHistory}
              currency={state.currency}
            />
          </section>

          {/* Cashflow Chart */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                <Activity className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Flujo de Caja del Periodo
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {flowChartData.subtitle} · {displayCurrency}
                </p>
              </div>
            </div>
            <MonthlyCashflowChart
              data={flowChartData.data}
              currency={displayCurrency}
              tall
            />
          </section>

          {/* Chart 2 & Top 5 Expenses: Weekday Spend + Top 5 */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
                  <CalendarDays className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Ritmo de Gastos por Día de la Semana
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Detecta qué días concentran más salidas en {rangeLabel}.
                  </p>
                </div>
              </div>
              <WeekdaySpendChart
                data={weekdaySpend}
                currency={displayCurrency}
              />
            </div>

            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                  <Flame className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Top 5 Gastos del Periodo
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Egresos individuales de mayor impacto en {rangeLabel}.
                  </p>
                </div>
              </div>

              {topExpenses.length === 0 ? (
                <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-slate-200 text-sm text-slate-400 dark:border-slate-800">
                  Sin gastos registrados en el periodo.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {topExpenses.map((tx, idx) => {
                    const visual = getCategoryVisual(
                      tx.category,
                      idx,
                      state.customCategories
                    );
                    const CatIcon = visual.icon;
                    return (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-[#151F34]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                            style={{ backgroundColor: visual.color }}
                          >
                            <CatIcon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                              {tx.description}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {tx.category} · {formatDateShort(tx.date)}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400">
                          -{maskMoney(tx.amount, displayCurrency)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Category Donut + Accounts Distribution */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                    <PieChart className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      {donutMode === 'expense'
                        ? `Gastos por categoría (${rangeLabel})`
                        : `Ingresos por categoría (${rangeLabel})`}
                    </h3>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Participación por categoría en el periodo elegido.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-[#151F34]">
                  <button
                    type="button"
                    onClick={() => setDonutMode('expense')}
                    className={`h-9 rounded-xl px-3.5 text-xs font-bold transition-colors ${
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
                    className={`h-9 rounded-xl px-3.5 text-xs font-bold transition-colors ${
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
                slices={
                  donutMode === 'expense'
                    ? periodStats.expenseSlices
                    : periodStats.incomeSlices
                }
                currency={displayCurrency}
                customCategories={state.customCategories}
                centerLabel={donutMode === 'expense' ? 'Egresos' : 'Ingresos'}
                emptyText={
                  donutMode === 'expense'
                    ? 'Sin gastos registrados en el período.'
                    : 'Sin ingresos registrados en el período.'
                }
              />
            </div>

            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                  <Wallet className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Distribución por Cuentas
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Porcentaje de liquidez equivalente en {state.currency} y suscripciones.
                  </p>
                </div>
              </div>
              <AccountsDistributionChart
                items={accountsDist}
                currency={state.currency}
              />
            </div>
          </section>

          {/* Ritmo de Gasto Mensual (Burn-up) + Calendario Mapa de Calor */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-3.5 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Seguimiento diario del mes ({monthlyBurnup.monthLabel})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Controla tu velocidad de gasto acumulada y tus rachas de días sin gastar.
                </p>
              </div>
              <input
                type="month"
                value={focusMonthISO}
                onChange={(e) => {
                  if (e.target.value) setFocusMonthISO(e.target.value);
                }}
                aria-label="Mes de análisis diario"
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs font-semibold text-slate-800 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 xl:col-span-7 dark:border-slate-800/80 dark:bg-[#0E1525]">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Ritmo de Gasto Mensual (Burn-up)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {monthlyBurnup.hasExplicitBudgets
                        ? `Meta según presupuestos configurados (${maskMoney(monthlyBurnup.budgetTarget, monthlyBurnup.displayCurrency)})`
                        : `Comparado contra tu gasto de ${monthlyBurnup.prevMonthLabel}`}
                    </p>
                  </div>
                </div>

                <div className="mb-4 grid grid-cols-3 gap-2.5">
                  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-[#151F34]">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Gastado a hoy
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 sm:text-base dark:text-white">
                      {maskMoney(monthlyBurnup.spentToDate, monthlyBurnup.displayCurrency)}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-[#151F34]">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {monthlyBurnup.remainingBudget >= 0 ? 'Margen disponible' : 'Exceso'}
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-sm font-bold tabular-nums sm:text-base ${
                        monthlyBurnup.remainingBudget >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {maskMoney(
                        Math.abs(monthlyBurnup.remainingBudget),
                        monthlyBurnup.displayCurrency
                      )}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-[#151F34]">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Cupo diario ({monthlyBurnup.daysRemaining}d)
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-indigo-600 sm:text-base dark:text-indigo-400">
                      {maskMoney(
                        monthlyBurnup.remainingDailyAllowance,
                        monthlyBurnup.displayCurrency
                      )}
                    </div>
                  </div>
                </div>

                <MonthlyBurnupChart data={monthlyBurnup} />
              </div>

              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 xl:col-span-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
                <div className="mb-4">
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Calendario Mapa de Calor
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Días sin gasto en verde y picos diarios de salida.
                  </p>
                </div>

                <div className="mb-4 grid grid-cols-3 gap-2.5">
                  <div className="rounded-2xl bg-emerald-50/80 p-3 dark:bg-emerald-950/30">
                    <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      Días sin gasto
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {spendHeatmap.noSpendDaysCount}/{spendHeatmap.activeDaysChecked}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-[#151F34]">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Mejor racha
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                      {spendHeatmap.longestNoSpendStreak}d
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3 dark:bg-[#151F34]">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Prom. diario
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 sm:text-base dark:text-white">
                      {maskMoney(spendHeatmap.avgDailySpend, spendHeatmap.displayCurrency)}
                    </div>
                  </div>
                </div>

                <SpendHeatmapCalendar data={spendHeatmap} />
              </div>
            </div>
          </section>

          {/* Flujo del Dinero (Sankey) */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Diagrama de Flujo del Dinero ({rangeLabel})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  De dónde provienen tus ingresos y cómo se distribuyen hacia necesidades, estilo de vida y ahorro.
                </p>
              </div>
              <div className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                Ingresos {maskMoney(sankeyFlow.totalIncome, sankeyFlow.displayCurrency)} · Gastos{' '}
                {maskMoney(sankeyFlow.totalExpense, sankeyFlow.displayCurrency)}
              </div>
            </div>
            <MoneyFlowSankeyChart data={sankeyFlow} />
          </section>

          {/* Balance 50 / 30 / 20 + Detector de Gastos Hormiga */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {/* Balance 50 / 30 / 20 */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Balance Personal 50 / 30 / 20
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {rule503020.statusLabel} · {rangeLabel}
                  </p>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                  Base: {maskMoney(rule503020.baseTotal, rule503020.displayCurrency)}
                </span>
              </div>

              <div className="space-y-4">
                {[
                  {
                    key: 'needs',
                    title: 'Necesidades y Obligaciones',
                    targetLabel: 'Meta ≤ 50%',
                    actualPct: rule503020.needsPct,
                    amount: rule503020.needsAmount,
                    targetPct: 50,
                    barColor: 'bg-indigo-600 dark:bg-indigo-400',
                    overWarning: rule503020.needsPct > 55,
                  },
                  {
                    key: 'wants',
                    title: 'Estilo de Vida y Deseos',
                    targetLabel: 'Meta ≤ 30%',
                    actualPct: rule503020.wantsPct,
                    amount: rule503020.wantsAmount,
                    targetPct: 30,
                    barColor: 'bg-pink-500 dark:bg-pink-400',
                    overWarning: rule503020.wantsPct > 35,
                  },
                  {
                    key: 'savings',
                    title: 'Ahorro / Excedente Neto',
                    targetLabel: 'Meta ≥ 20%',
                    actualPct: rule503020.savingsPct,
                    amount: rule503020.savingsAmount,
                    targetPct: 20,
                    barColor: 'bg-emerald-500',
                    overWarning:
                      rule503020.hasIncomeBase && rule503020.savingsPct < 15,
                  },
                ].map((pillar) => (
                  <div
                    key={pillar.key}
                    className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                          {pillar.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {pillar.targetLabel}
                          {pillar.overWarning ? ' · Requiere ajuste' : ' · En rango'}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {maskMoney(pillar.amount, rule503020.displayCurrency)}
                        </span>
                        <span className="ml-2 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          {pillar.actualPct.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                    <div className="relative mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${pillar.barColor}`}
                        style={{ width: `${Math.min(100, Math.max(0, pillar.actualPct))}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-slate-900/50 dark:bg-white/60"
                        style={{ left: `${pillar.targetPct}%` }}
                        title={pillar.targetLabel}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {(rule503020.needsCategories.length > 0 ||
                rule503020.wantsCategories.length > 0) && (
                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
                  <div>
                    <div className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                      Top Necesidades
                    </div>
                    <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {rule503020.needsCategories.slice(0, 3).map((c) => (
                        <div
                          key={c.category}
                          className="flex justify-between gap-2"
                        >
                          <span className="truncate">{c.category}</span>
                          <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {maskMoney(c.amount, rule503020.displayCurrency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                      Top Deseos
                    </div>
                    <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {rule503020.wantsCategories.slice(0, 3).map((c) => (
                        <div
                          key={c.category}
                          className="flex justify-between gap-2"
                        >
                          <span className="truncate">{c.category}</span>
                          <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {maskMoney(c.amount, rule503020.displayCurrency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Detector de Gastos Hormiga */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Detector de Gastos Hormiga
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Compras pequeñas repetidas de hasta {maskMoney(antExpenses.threshold, antExpenses.displayCurrency)}.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {antPresetValues.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAntThreshold(val)}
                      className={`h-8 rounded-lg px-2.5 font-mono text-xs font-bold transition-colors ${
                        antThreshold === val
                          ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#151F34] dark:text-slate-300'
                      }`}
                    >
                      ≤{val}
                    </button>
                  ))}
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={antThreshold}
                    onChange={(e) => {
                      const n = parseFloat(e.target.value);
                      if (Number.isFinite(n) && n > 0) setAntThreshold(n);
                    }}
                    aria-label="Umbral personalizado de gasto hormiga"
                    className="h-8 w-20 rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs font-bold text-slate-800 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                  />
                </div>
              </div>

              <div className="mb-4 grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-amber-50/80 p-3 dark:bg-amber-950/30">
                  <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    En el periodo
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-900 sm:text-base dark:text-amber-200">
                    {maskMoney(antExpenses.totalSmallSpend, antExpenses.displayCurrency)}
                  </div>
                  <div className="text-[10px] text-amber-700/80 dark:text-amber-300/80">
                    {antExpenses.smallTxCount} salidas
                  </div>
                </div>
                <div className="rounded-2xl bg-slate-50 p-3 dark:bg-[#151F34]">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Peso del gasto
                  </div>
                  <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                    {antExpenses.pctOfTotalExpenses.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-400">sobre egresos</div>
                </div>
                <div className="rounded-2xl bg-rose-50/80 p-3 dark:bg-rose-950/30">
                  <div className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                    Impacto anual est.
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-rose-700 sm:text-base dark:text-rose-300">
                    {maskMoney(antExpenses.annualizedImpact, antExpenses.displayCurrency)}
                  </div>
                  <div className="text-[10px] text-rose-600/80 dark:text-rose-400/80">
                    al ritmo actual
                  </div>
                </div>
              </div>

              {antExpenses.groups.length === 0 ? (
                <div className="flex h-36 items-center justify-center rounded-2xl border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-800">
                  No hay gastos menores o iguales a{' '}
                  {maskMoney(antExpenses.threshold, antExpenses.displayCurrency)} en este periodo.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {antExpenses.groups.map((grp) => (
                    <div
                      key={grp.key}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900 dark:text-white">
                          {grp.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {grp.category} · {grp.count}{' '}
                          {grp.count === 1 ? 'vez' : 'veces'} · prom.{' '}
                          {maskMoney(grp.average, antExpenses.displayCurrency)}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono tabular-nums">
                        <div className="font-bold text-rose-600 dark:text-rose-400">
                          {maskMoney(grp.total, antExpenses.displayCurrency)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          ~{maskMoney(grp.annualized, antExpenses.displayCurrency)}/año
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Salud y Antigüedad de Cartera por Cobrar (Aging & ROI) */}
          {(receivablesAging.activeGrantedCount > 0 ||
            receivablesAging.settledGrantedCount > 0) && (
            <section className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Salud y Antigüedad de Cartera por Cobrar
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Recuperación real, ROI acumulado y mora de préstamos otorgados ({state.currency})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    exportReceivablesAgingCSV(
                      receivablesAging,
                      state.loans,
                      todayISO,
                      state.currency,
                      state.exchangeRates
                    )
                  }
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:text-slate-200"
                >
                  <Download className="h-4 w-4" />
                  <span>Exportar Cartera CSV</span>
                </button>
              </div>

              <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Tasa de recuperación
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {receivablesAging.recoveryRatePct.toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Cobrado: {maskMoney(receivablesAging.totalCollected, state.currency)}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    ROI real ganado
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                    +{receivablesAging.roiPct.toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Intereses: {maskMoney(receivablesAging.interestEarnedToDate, state.currency)}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Pendiente por cobrar
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {maskMoney(receivablesAging.totalPendingReceivable, state.currency)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {receivablesAging.activeGrantedCount} activos · {receivablesAging.settledGrantedCount} liquidados
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Capital prestado
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {maskMoney(receivablesAging.totalGrantedPrincipal, state.currency)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Histórico total otorgado
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {receivablesAging.buckets.map((b) => {
                  const tone =
                    b.key === 'current'
                      ? 'bg-emerald-500'
                      : b.key === 'days1to15'
                      ? 'bg-amber-500'
                      : b.key === 'days16to30'
                      ? 'bg-orange-500'
                      : 'bg-rose-600';
                  return (
                    <div
                      key={b.key}
                      className="rounded-2xl border border-slate-200/80 p-3.5 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <span>{b.label}</span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {b.pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-1.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                        {maskMoney(b.amount, state.currency)}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {b.installmentCount}{' '}
                        {b.installmentCount === 1 ? 'cuota' : 'cuotas'}
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${tone}`}
                          style={{ width: `${Math.min(100, b.pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Análisis por #Etiquetas & Estado de Cuenta por Contraparte */}
          {(tagBreakdown.length > 0 || counterpartyStatements.length > 0) && (
            <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              {/* Tags Breakdown */}
              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
                <div className="mb-4 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                    <Hash className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Análisis por #Etiquetas
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Volumen de movimientos y cartera agrupado por etiquetas ({rangeLabel}).
                    </p>
                  </div>
                </div>

                {tagBreakdown.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    Agrega #etiquetas a tus movimientos o préstamos para analizar proyectos o eventos.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tagBreakdown.slice(0, 8).map((item) => (
                      <div
                        key={item.tag}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs first:pt-0 last:pb-0"
                      >
                        <div>
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {item.tag}
                          </span>
                          <div className="text-[11px] text-slate-400">
                            {item.txCount} movs · {item.loanCount} préstamos
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 font-mono font-semibold tabular-nums">
                          {item.income > 0 && (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              +{maskMoney(item.income, state.currency)}
                            </span>
                          )}
                          {item.expense > 0 && (
                            <span className="text-rose-600 dark:text-rose-400">
                              -{maskMoney(item.expense, state.currency)}
                            </span>
                          )}
                          {item.loanPending > 0 && (
                            <span className="text-amber-600 dark:text-amber-400">
                              Pend: {maskMoney(item.loanPending, state.currency)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Estado de Cuenta por Deudor / Contraparte */}
              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                      <Users className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        Estado de Cuenta por Persona
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Resumen consolidado por contraparte listo para compartir.
                      </p>
                    </div>
                  </div>

                  {counterpartyStatements.length > 0 && activeCounterparty && (
                    <select
                      value={activeCounterparty.counterpartyKey}
                      onChange={(e) => setSelectedCounterpartyKey(e.target.value)}
                      className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                    >
                      {counterpartyStatements.map((c) => (
                        <option key={c.counterpartyKey} value={c.counterpartyKey}>
                          {c.counterpartyName} ({c.loansCount})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {!activeCounterparty ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    No hay préstamos registrados para generar estados por persona.
                  </p>
                ) : (
                  (() => {
                    const stText = formatCounterpartyStatementText(
                      activeCounterparty,
                      state.currency,
                      todayISO
                    );
                    const waPhone = (activeCounterparty.phone ?? '').replace(
                      /[^\d]/g,
                      ''
                    );
                    const waHref = `https://wa.me/${waPhone}?text=${encodeURIComponent(
                      stText
                    )}`;
                    return (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                          <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#151F34]">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Por cobrar
                            </div>
                            <div className="font-mono text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                              {maskMoney(
                                activeCounterparty.receivablePendingBase,
                                state.currency
                              )}
                            </div>
                          </div>
                          <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#151F34]">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Por pagar
                            </div>
                            <div className="font-mono text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400">
                              {maskMoney(
                                activeCounterparty.payablePendingBase,
                                state.currency
                              )}
                            </div>
                          </div>
                          <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#151F34]">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Abonado total
                            </div>
                            <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                              {maskMoney(
                                activeCounterparty.totalPaidBase,
                                state.currency
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 px-3.5 dark:divide-slate-800 dark:border-slate-800">
                          {activeCounterparty.items.map((it) => (
                            <div
                              key={it.loan.id}
                              className="flex items-center justify-between gap-2 py-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-slate-900 dark:text-white">
                                  {it.loan.title}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {it.loan.direction === 'granted'
                                    ? 'Por cobrar'
                                    : 'Por pagar'}{' '}
                                  ·{' '}
                                  {it.isSettled
                                    ? 'Liquidado'
                                    : it.overdueCount > 0
                                    ? `${it.overdueCount} vencida(s)`
                                    : it.nextDueDate
                                    ? `Próx: ${formatDateShort(it.nextDueDate)}`
                                    : 'Al día'}
                                </div>
                              </div>
                              <div className="shrink-0 text-right font-mono font-bold tabular-nums">
                                <div className="text-slate-900 dark:text-white">
                                  {maskMoney(it.pending, it.currency)}
                                </div>
                                <div className="text-[10px] font-normal text-slate-400">
                                  de {maskMoney(it.agreedTotal, it.currency)}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="no-print flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyCounterpartyStatement(
                                stText,
                                activeCounterparty.counterpartyKey
                              )
                            }
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:text-slate-200"
                          >
                            {copiedStatementKey ===
                            activeCounterparty.counterpartyKey ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                <span>Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copiar estado</span>
                              </>
                            )}
                          </button>

                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>WhatsApp</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:text-slate-200"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Imprimir</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()
                )}
              </div>
            </section>
          )}

          {/* Chart 4 & Chart 5 + Debt Concentration: Top Debtors + Interest vs Principal */}
          <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Top Deudores y Avance de Cobros
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Comparativa cobrado vs. saldo pendiente por persona.
                  </p>
                </div>
              </div>
              <TopDebtorsBarChart
                items={topDebtors}
                currency={state.currency}
              />
            </div>

            <div className="space-y-6">
              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
                <div className="mb-4 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                    <Coins className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Intereses Ganados vs. Capital Recuperado
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Desglose real de rendimientos cobrados incluyendo excedentes.
                    </p>
                  </div>
                </div>
                <InterestVsPrincipalChart
                  summary={interestSummary}
                  currency={state.currency}
                />
              </div>

              {stats.debtSlices.length > 0 && (
                <div className="rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
                  <div className="mb-4 flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                      <PieChart className="h-4 w-4" />
                    </span>
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        Concentración de Deuda por Préstamo
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Peso relativo de cada obligación activa sobre tu saldo deudor total.
                      </p>
                    </div>
                  </div>
                  <CategoryDonutChart
                    slices={stats.debtSlices}
                    currency={state.currency}
                    centerLabel="Saldo Deuda"
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Printable Financial Statement & Exports */}
      {tab === 'statements' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-8 dark:border-slate-800/80 dark:bg-[#0E1525]">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {selectedAccount
                    ? `Estado de Cuenta — ${selectedAccount.name}`
                    : 'Estado Financiero Consolidado — Kaudal'}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Periodo: {rangeLabel} · Fecha de corte: {formatDateShort(todayISO)} · Moneda: {displayCurrency}
                </p>
              </div>
              <div className="no-print flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportFullReportCSV}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#151F34]"
                >
                  <Download className="h-4 w-4" />
                  <span>Exportar CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500"
                >
                  <Printer className="h-4 w-4" />
                  <span>Imprimir / PDF</span>
                </button>
              </div>
            </div>

            {selectedAccount && accountStatementSummary ? (
              <div className="mt-6 space-y-6">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="rounded-2xl bg-slate-50 p-3.5 dark:bg-[#151F34]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Saldo actual
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                      {maskMoney(selectedAccount.balance, displayCurrency)}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-emerald-50/70 p-3.5 dark:bg-emerald-950/25">
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                      Ingresos oper.
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      +{maskMoney(accountStatementSummary.opIncome, displayCurrency)}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-rose-50/70 p-3.5 dark:bg-rose-950/25">
                    <div className="text-[11px] text-rose-700 dark:text-rose-300">
                      Gastos oper.
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums text-rose-700 dark:text-rose-400">
                      -{maskMoney(accountStatementSummary.opExpense, displayCurrency)}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-sky-50/70 p-3.5 dark:bg-sky-950/25">
                    <div className="text-[11px] text-sky-700 dark:text-sky-300">
                      Transf. entradas
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums text-sky-700 dark:text-sky-400">
                      +{maskMoney(accountStatementSummary.transfersIn, displayCurrency)}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-50 p-3.5 dark:bg-[#151F34]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Transf. salidas
                    </div>
                    <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-800 dark:text-slate-200">
                      -{maskMoney(accountStatementSummary.transfersOut, displayCurrency)}
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="mb-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Libro auxiliar de movimientos ({periodAllTransactions.length})
                  </h3>
                  {periodAllTransactions.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400 dark:border-slate-800">
                      Sin movimientos ni transferencias en {rangeLabel} para esta cuenta.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-[#151F34] dark:text-slate-400">
                          <tr>
                            <th className="px-4 py-3">Fecha</th>
                            <th className="px-4 py-3">Concepto</th>
                            <th className="px-4 py-3">Categoría / Contraparte</th>
                            <th className="px-4 py-3 text-right">Monto</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {periodAllTransactions.map((tx) => {
                            const txCurr = getTransactionCurrency(
                              tx,
                              state.accounts,
                              state.currency
                            );
                            const counterpartName = tx.transferAccountId
                              ? accountNameById.get(tx.transferAccountId)
                              : undefined;
                            return (
                              <tr key={tx.id}>
                                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-500 dark:text-slate-400">
                                  {formatDateShort(tx.date)}
                                </td>
                                <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                                  <div className="flex items-center gap-2">
                                    {tx.isTransfer && (
                                      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                                    )}
                                    <span>{tx.description}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                                  {tx.isTransfer
                                    ? tx.type === 'income'
                                      ? `Desde ${counterpartName ?? 'otra cuenta'}`
                                      : `Hacia ${counterpartName ?? 'otra cuenta'}`
                                    : tx.category}
                                </td>
                                <td
                                  className={`whitespace-nowrap px-4 py-2.5 text-right font-mono font-bold tabular-nums ${
                                    tx.isTransfer
                                      ? 'text-sky-600 dark:text-sky-400'
                                      : tx.type === 'income'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {tx.type === 'income' ? '+' : '-'}
                                  {maskMoney(tx.amount, txCurr)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-2">
                <div>
                  <h3 className="mb-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Balance de Activos y Pasivos
                  </h3>
                  <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-600 dark:text-slate-300">
                        Liquidez en Caja / Bancos
                      </dt>
                      <dd className="font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                        {maskMoney(liquidCash, state.currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-600 dark:text-slate-300">
                        Préstamos Otorgados por Cobrar
                      </dt>
                      <dd className="font-mono font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                        {maskMoney(stats.totalReceivable, state.currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-600 dark:text-slate-300">
                        Pasivos por Préstamos (Capital)
                      </dt>
                      <dd className="font-mono font-medium tabular-nums text-rose-600 dark:text-rose-400">
                        -{maskMoney(stats.totalDebtBalance, state.currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between pt-3 font-semibold">
                      <dt className="text-slate-900 dark:text-white">
                        Patrimonio Neto Consolidado
                      </dt>
                      <dd className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                        {maskMoney(
                          liquidCash + stats.totalReceivable - stats.totalDebtBalance,
                          state.currency
                        )}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div>
                  <h3 className="mb-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Resumen del Periodo ({rangeLabel})
                  </h3>
                  <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-600 dark:text-slate-300">
                        Ingresos del periodo
                      </dt>
                      <dd className="font-mono font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                        +{maskMoney(periodStats.income, state.currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-600 dark:text-slate-300">
                        Gastos del periodo
                      </dt>
                      <dd className="font-mono font-medium tabular-nums text-rose-600 dark:text-rose-400">
                        -{maskMoney(periodStats.expense, state.currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-600 dark:text-slate-300">
                        Balance neto del periodo
                      </dt>
                      <dd className="font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                        {maskMoney(periodStats.net, state.currency)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-600 dark:text-slate-300">
                        Tasa de Ahorro del periodo
                      </dt>
                      <dd className="font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                        {periodStats.savingsRatePct.toFixed(1)}%
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
