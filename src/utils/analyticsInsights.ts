import {
  CurrencyCode,
  CustomCategory,
  ExchangeRates,
  FinanceState,
  Loan,
  Transaction,
} from '../types/finance';
import { formatDayMonth, shiftISODays } from './dateRange';
import {
  advanceRecurringRuleDate,
  advanceSubscriptionDate,
  computeLiquidBalance,
  convertCurrency,
  diffDays,
  exportToCSV,
  formatCurrency,
  formatDateShort,
  getAccountCurrency,
  getLoanCurrency,
  getLoanMetrics,
  getTxAmountInBase,
  roundMoney,
} from './financeMath';

export interface CategoryComparisonItem {
  category: string;
  currentAmount: number;
  prevAmount: number;
  deltaPct: number | null;
}

export interface PeriodComparisonSummary {
  fromDate: string;
  toDate: string;
  prevFromDate: string;
  prevToDate: string;
  prevLabel: string;
  incomeCurrent: number;
  incomePrev: number;
  incomeDeltaPct: number | null;
  expenseCurrent: number;
  expensePrev: number;
  expenseDeltaPct: number | null;
  netCurrent: number;
  netPrev: number;
  savingsRateCurrent: number;
  savingsRatePrev: number;
  savingsRateDeltaPts: number;
  categoryComparisons: CategoryComparisonItem[];
}

export function buildPeriodComparison(params: {
  state: FinanceState;
  fromDate: string;
  toDate: string;
  accountIdFilter?: string;
}): PeriodComparisonSummary {
  const { state, fromDate, toDate, accountIdFilter = 'all' } = params;
  const baseCurrency = state.currency;
  const rates = state.exchangeRates;
  const singleAccount =
    accountIdFilter !== 'all'
      ? state.accounts.find((a) => a.id === accountIdFilter)
      : undefined;
  const displayCurrency = singleAccount
    ? getAccountCurrency(singleAccount, baseCurrency)
    : baseCurrency;

  const spanDays = Math.max(1, diffDays(fromDate, toDate) + 1);
  const prevToDate = shiftISODays(fromDate, -1);
  const prevFromDate = shiftISODays(prevToDate, -(spanDays - 1));
  const prevLabel = `${formatDayMonth(prevFromDate)} – ${formatDayMonth(prevToDate)}`;

  const amtForDisplay = (tx: Transaction) => {
    if (singleAccount) {
      return convertCurrency(
        tx.amount,
        tx.currency ?? singleAccount.currency ?? baseCurrency,
        displayCurrency,
        rates
      );
    }
    return getTxAmountInBase(tx, state.accounts, baseCurrency, rates);
  };

  let incomeCurrent = 0;
  let expenseCurrent = 0;
  let incomePrev = 0;
  let expensePrev = 0;

  const currCatMap = new Map<string, number>();
  const prevCatMap = new Map<string, number>();

  for (const tx of state.transactions) {
    if (tx.isTransfer) continue;
    if (accountIdFilter !== 'all' && tx.accountId !== accountIdFilter) continue;

    const amt = amtForDisplay(tx);
    if (tx.date >= fromDate && tx.date <= toDate) {
      if (tx.type === 'income') {
        incomeCurrent += amt;
      } else {
        expenseCurrent += amt;
        currCatMap.set(tx.category, (currCatMap.get(tx.category) ?? 0) + amt);
      }
    } else if (tx.date >= prevFromDate && tx.date <= prevToDate) {
      if (tx.type === 'income') {
        incomePrev += amt;
      } else {
        expensePrev += amt;
        prevCatMap.set(tx.category, (prevCatMap.get(tx.category) ?? 0) + amt);
      }
    }
  }

  incomeCurrent = roundMoney(incomeCurrent);
  expenseCurrent = roundMoney(expenseCurrent);
  incomePrev = roundMoney(incomePrev);
  expensePrev = roundMoney(expensePrev);

  const netCurrent = roundMoney(incomeCurrent - expenseCurrent);
  const netPrev = roundMoney(incomePrev - expensePrev);

  const savingsRateCurrent =
    incomeCurrent > 0
      ? Math.round(((incomeCurrent - expenseCurrent) / incomeCurrent) * 100)
      : 0;
  const savingsRatePrev =
    incomePrev > 0
      ? Math.round(((incomePrev - expensePrev) / incomePrev) * 100)
      : 0;

  const allCats = new Set([...currCatMap.keys(), ...prevCatMap.keys()]);
  const categoryComparisons: CategoryComparisonItem[] = Array.from(allCats)
    .map((category) => {
      const curr = roundMoney(currCatMap.get(category) ?? 0);
      const prev = roundMoney(prevCatMap.get(category) ?? 0);
      const deltaPct =
        prev > 0 ? Math.round(((curr - prev) / prev) * 1000) / 10 : null;
      return {
        category,
        currentAmount: curr,
        prevAmount: prev,
        deltaPct,
      };
    })
    .sort(
      (a, b) =>
        Math.max(b.currentAmount, b.prevAmount) -
        Math.max(a.currentAmount, a.prevAmount)
    )
    .slice(0, 6);

  return {
    fromDate,
    toDate,
    prevFromDate,
    prevToDate,
    prevLabel,
    incomeCurrent,
    incomePrev,
    incomeDeltaPct:
      incomePrev > 0
        ? Math.round(((incomeCurrent - incomePrev) / incomePrev) * 1000) / 10
        : null,
    expenseCurrent,
    expensePrev,
    expenseDeltaPct:
      expensePrev > 0
        ? Math.round(((expenseCurrent - expensePrev) / expensePrev) * 1000) / 10
        : null,
    netCurrent,
    netPrev,
    savingsRateCurrent,
    savingsRatePrev,
    savingsRateDeltaPts: savingsRateCurrent - savingsRatePrev,
    categoryComparisons,
  };
}

export interface CashflowProjectionPoint {
  date: string;
  label: string;
  projectedBalance: number;
  inflow: number;
  outflow: number;
}

export interface CashflowScheduledEvent {
  id: string;
  date: string;
  title: string;
  source: 'loan' | 'subscription' | 'recurring';
  direction: 'inflow' | 'outflow';
  amount: number;
  currency: CurrencyCode;
}

export interface CashflowProjectionResult {
  days: 30 | 60;
  displayCurrency: CurrencyCode;
  startBalance: number;
  endBalance: number;
  minBalance: number;
  minBalanceDate: string;
  totalInflows: number;
  totalOutflows: number;
  points: CashflowProjectionPoint[];
  events: CashflowScheduledEvent[];
}

export function buildCashflowProjection(params: {
  state: FinanceState;
  days: 30 | 60;
  todayISO: string;
  accountIdFilter?: string;
}): CashflowProjectionResult {
  const { state, days, todayISO, accountIdFilter = 'all' } = params;
  const baseCurrency = state.currency;
  const rates = state.exchangeRates;
  const singleAccount =
    accountIdFilter !== 'all'
      ? state.accounts.find((a) => a.id === accountIdFilter)
      : undefined;
  const displayCurrency = singleAccount
    ? getAccountCurrency(singleAccount, baseCurrency)
    : baseCurrency;

  const startBalance = singleAccount
    ? roundMoney(singleAccount.balance)
    : computeLiquidBalance(state);

  const endISO = shiftISODays(todayISO, days);
  const events: CashflowScheduledEvent[] = [];

  // 1. Loans unpaid installments due between today and endISO (only when consolidated view, since loans aren't bound to one account)
  if (!singleAccount) {
    for (const loan of state.loans) {
      const loanCurr = getLoanCurrency(loan, baseCurrency);
      for (const inst of loan.installments) {
        if (inst.status === 'paid') continue;
        // Include today's unpaid or upcoming installments in window
        if (inst.dueDate >= todayISO && inst.dueDate <= endISO) {
          const left = Math.max(0, inst.totalAmount - inst.paidAmount);
          const conv = convertCurrency(left, loanCurr, displayCurrency, rates);
          if (conv <= 0) continue;
          events.push({
            id: `proj-loan-${loan.id}-${inst.id}`,
            date: inst.dueDate,
            title: `${loan.direction === 'granted' ? 'Cobro' : 'Pago'}: ${loan.title} (${loan.counterparty})`,
            source: 'loan',
            direction: loan.direction === 'granted' ? 'inflow' : 'outflow',
            amount: conv,
            currency: displayCurrency,
          });
        }
      }
    }
  }

  // 2. Active subscriptions
  for (const sub of state.subscriptions ?? []) {
    if (sub.status !== 'active') continue;
    if (singleAccount && sub.accountId !== singleAccount.id) continue;
    let cursor = sub.nextBillingDate;
    let guard = 0;
    while (cursor && cursor <= endISO && guard < 12) {
      if (cursor >= todayISO) {
        const conv = convertCurrency(
          sub.amount,
          baseCurrency,
          displayCurrency,
          rates
        );
        events.push({
          id: `proj-sub-${sub.id}-${cursor}-${guard}`,
          date: cursor,
          title: `Suscripción: ${sub.name}`,
          source: 'subscription',
          direction: 'outflow',
          amount: conv,
          currency: displayCurrency,
        });
      }
      cursor = advanceSubscriptionDate(cursor, sub.cycle, sub.billingDay);
      guard++;
    }
  }

  // 3. Active recurring rules
  for (const rule of state.recurringRules ?? []) {
    if (rule.status !== 'active') continue;
    if (singleAccount && rule.accountId !== singleAccount.id) continue;
    const ruleAcc = state.accounts.find((a) => a.id === rule.accountId);
    const ruleCurr =
      rule.currency ?? getAccountCurrency(ruleAcc, baseCurrency);
    let cursor = rule.nextRunDate;
    let guard = 0;
    while (cursor && cursor <= endISO && guard < 12) {
      if (cursor >= todayISO) {
        const conv = convertCurrency(
          rule.amount,
          ruleCurr,
          displayCurrency,
          rates
        );
        events.push({
          id: `proj-rec-${rule.id}-${cursor}-${guard}`,
          date: cursor,
          title: `Recurrente: ${rule.name}`,
          source: 'recurring',
          direction: rule.type === 'income' ? 'inflow' : 'outflow',
          amount: conv,
          currency: displayCurrency,
        });
      }
      cursor = advanceRecurringRuleDate(cursor, rule.cycle, rule.billingDay);
      guard++;
    }
  }

  events.sort((a, b) => a.date.localeCompare(b.date));

  const dailyDeltas = new Map<string, { inflow: number; outflow: number }>();
  let totalInflows = 0;
  let totalOutflows = 0;

  for (const ev of events) {
    const entry = dailyDeltas.get(ev.date) ?? { inflow: 0, outflow: 0 };
    if (ev.direction === 'inflow') {
      entry.inflow += ev.amount;
      totalInflows += ev.amount;
    } else {
      entry.outflow += ev.amount;
      totalOutflows += ev.amount;
    }
    dailyDeltas.set(ev.date, entry);
  }

  const points: CashflowProjectionPoint[] = [];
  let running = startBalance;
  let minBalance = startBalance;
  let minBalanceDate = todayISO;

  for (let i = 0; i <= days; i++) {
    const d = shiftISODays(todayISO, i);
    const delta = dailyDeltas.get(d);
    const inflow = roundMoney(delta?.inflow ?? 0);
    const outflow = roundMoney(delta?.outflow ?? 0);
    running = roundMoney(running + inflow - outflow);

    if (running < minBalance) {
      minBalance = running;
      minBalanceDate = d;
    }

    const [, m, day] = d.split('-');
    points.push({
      date: d,
      label: `${day}/${m}`,
      projectedBalance: running,
      inflow,
      outflow,
    });
  }

  return {
    days,
    displayCurrency,
    startBalance: roundMoney(startBalance),
    endBalance: roundMoney(running),
    minBalance: roundMoney(minBalance),
    minBalanceDate,
    totalInflows: roundMoney(totalInflows),
    totalOutflows: roundMoney(totalOutflows),
    points,
    events,
  };
}

export interface AgingBucketSummary {
  key: 'current' | 'days1to15' | 'days16to30' | 'over30';
  label: string;
  amount: number;
  installmentCount: number;
  pct: number;
}

export interface ReceivablesAgingSummary {
  totalGrantedPrincipal: number;
  totalCollected: number;
  totalPendingReceivable: number;
  interestEarnedToDate: number;
  recoveryRatePct: number;
  roiPct: number;
  activeGrantedCount: number;
  settledGrantedCount: number;
  buckets: AgingBucketSummary[];
}

export function buildReceivablesAgingSummary(
  loans: Loan[],
  todayISO: string,
  baseCurrency: CurrencyCode = 'USD',
  rates?: ExchangeRates
): ReceivablesAgingSummary {
  const granted = loans.filter((l) => l.direction === 'granted');

  let totalGrantedPrincipal = 0;
  let totalCollected = 0;
  let totalPendingReceivable = 0;
  let interestEarnedToDate = 0;
  let activeGrantedCount = 0;
  let settledGrantedCount = 0;

  let currentAmt = 0;
  let currentCount = 0;
  let d15Amt = 0;
  let d15Count = 0;
  let d30Amt = 0;
  let d30Count = 0;
  let over30Amt = 0;
  let over30Count = 0;

  for (const loan of granted) {
    const loanCurr = getLoanCurrency(loan, baseCurrency);
    const metrics = getLoanMetrics(loan, todayISO);
    if (metrics.isSettled) settledGrantedCount++;
    else activeGrantedCount++;

    totalGrantedPrincipal += convertCurrency(
      loan.principalAmount,
      loanCurr,
      baseCurrency,
      rates
    );

    const rawPaid =
      loan.installments.reduce((s, i) => s + i.paidAmount, 0) +
      (loan.extraPrepaymentsTotal ?? 0);
    totalCollected += convertCurrency(rawPaid, loanCurr, baseCurrency, rates);

    for (const inst of loan.installments) {
      const paid = Math.max(0, inst.paidAmount);
      const total = Math.max(0, inst.totalAmount);
      if (paid > 0) {
        if (paid >= total - 0.01) {
          interestEarnedToDate += convertCurrency(
            inst.interest + Math.max(0, paid - total),
            loanCurr,
            baseCurrency,
            rates
          );
        } else if (total > 0) {
          interestEarnedToDate += convertCurrency(
            inst.interest * (paid / total),
            loanCurr,
            baseCurrency,
            rates
          );
        }
      }

      if (inst.status === 'paid') continue;
      const left = Math.max(0, total - paid);
      if (left <= 0.01) continue;
      const leftBase = convertCurrency(left, loanCurr, baseCurrency, rates);
      totalPendingReceivable += leftBase;

      const overdueDays = diffDays(inst.dueDate, todayISO);
      if (overdueDays <= loan.graceDays) {
        currentAmt += leftBase;
        currentCount++;
      } else if (overdueDays <= 15) {
        d15Amt += leftBase;
        d15Count++;
      } else if (overdueDays <= 30) {
        d30Amt += leftBase;
        d30Count++;
      } else {
        over30Amt += leftBase;
        over30Count++;
      }
    }
  }

  totalGrantedPrincipal = roundMoney(totalGrantedPrincipal);
  totalCollected = roundMoney(totalCollected);
  totalPendingReceivable = roundMoney(totalPendingReceivable);
  interestEarnedToDate = roundMoney(interestEarnedToDate);

  const totalPortfolioAgreed = totalCollected + totalPendingReceivable;
  const recoveryRatePct =
    totalPortfolioAgreed > 0
      ? Math.round((totalCollected / totalPortfolioAgreed) * 1000) / 10
      : 0;
  const roiPct =
    totalGrantedPrincipal > 0
      ? Math.round((interestEarnedToDate / totalGrantedPrincipal) * 1000) / 10
      : 0;

  const pctOf = (v: number) =>
    totalPendingReceivable > 0
      ? Math.round((v / totalPendingReceivable) * 1000) / 10
      : 0;

  return {
    totalGrantedPrincipal,
    totalCollected,
    totalPendingReceivable,
    interestEarnedToDate,
    recoveryRatePct,
    roiPct,
    activeGrantedCount,
    settledGrantedCount,
    buckets: [
      {
        key: 'current',
        label: 'Al día / Vigente',
        amount: roundMoney(currentAmt),
        installmentCount: currentCount,
        pct: pctOf(currentAmt),
      },
      {
        key: 'days1to15',
        label: '1 – 15 días vencido',
        amount: roundMoney(d15Amt),
        installmentCount: d15Count,
        pct: pctOf(d15Amt),
      },
      {
        key: 'days16to30',
        label: '16 – 30 días vencido',
        amount: roundMoney(d30Amt),
        installmentCount: d30Count,
        pct: pctOf(d30Amt),
      },
      {
        key: 'over30',
        label: '+30 días vencido',
        amount: roundMoney(over30Amt),
        installmentCount: over30Count,
        pct: pctOf(over30Amt),
      },
    ],
  };
}

export function exportReceivablesAgingCSV(
  summary: ReceivablesAgingSummary,
  loans: Loan[],
  todayISO: string,
  baseCurrency: CurrencyCode,
  rates?: ExchangeRates
) {
  const rows: (string | number)[][] = [
    ['SALUD DE CARTERA POR COBRAR KAUDAL', todayISO, baseCurrency],
    ['Capital otorgado total', summary.totalGrantedPrincipal.toFixed(2)],
    ['Total cobrado (capital + interés)', summary.totalCollected.toFixed(2)],
    ['Interés ganado real', summary.interestEarnedToDate.toFixed(2)],
    ['Saldo pendiente por cobrar', summary.totalPendingReceivable.toFixed(2)],
    ['Tasa de recuperación (%)', `${summary.recoveryRatePct}%`],
    ['ROI real acumulado (%)', `${summary.roiPct}%`],
    [],
    ['ANTIGÜEDAD DE SALDOS', 'Cuotas', 'Monto', '% del pendiente'],
    ...summary.buckets.map((b) => [
      b.label,
      b.installmentCount,
      b.amount.toFixed(2),
      `${b.pct}%`,
    ]),
    [],
    [
      'PRÉSTAMO',
      'Deudor / Contraparte',
      'Moneda',
      'Capital',
      'Cobrado',
      'Pendiente',
      `Pendiente (${baseCurrency})`,
      'Próximo vencimiento',
      'Estado',
    ],
    ...loans
      .filter((l) => l.direction === 'granted')
      .map((l) => {
        const m = getLoanMetrics(l, todayISO);
        const loanCurr = getLoanCurrency(l, baseCurrency);
        const pendingConv = convertCurrency(
          m.remainingTotalWithInterest,
          loanCurr,
          baseCurrency,
          rates
        );
        return [
          l.title,
          l.counterparty,
          loanCurr,
          l.principalAmount.toFixed(2),
          m.totalPaid.toFixed(2),
          m.remainingTotalWithInterest.toFixed(2),
          pendingConv.toFixed(2),
          m.nextDue ? m.nextDue.dueDate : 'Liquidado',
          m.isSettled
            ? 'Liquidado'
            : m.overdueInstallments.length > 0
            ? `Vencido (${m.overdueInstallments.length} cuota/s)`
            : 'Al día',
        ];
      }),
  ];
  exportToCSV(`kaudal-cartera-por-cobrar-${todayISO}.csv`, rows);
}

export interface TagBreakdownItem {
  tag: string;
  expense: number;
  income: number;
  loanPending: number;
  txCount: number;
  loanCount: number;
}

export function buildTagBreakdown(params: {
  transactions: Transaction[];
  loans: Loan[];
  state: FinanceState;
}): TagBreakdownItem[] {
  const { transactions, loans, state } = params;
  const baseCurrency = state.currency;
  const rates = state.exchangeRates;
  const map = new Map<string, TagBreakdownItem>();

  const ensure = (tag: string) => {
    const clean = tag.startsWith('#') ? tag : `#${tag}`;
    const key = clean.toLowerCase();
    let item = map.get(key);
    if (!item) {
      item = {
        tag: clean,
        expense: 0,
        income: 0,
        loanPending: 0,
        txCount: 0,
        loanCount: 0,
      };
      map.set(key, item);
    }
    return item;
  };

  for (const tx of transactions) {
    if (tx.isTransfer || !Array.isArray(tx.tags) || tx.tags.length === 0) continue;
    const amt = getTxAmountInBase(tx, state.accounts, baseCurrency, rates);
    for (const t of tx.tags) {
      const entry = ensure(t);
      if (tx.type === 'expense') entry.expense = roundMoney(entry.expense + amt);
      else entry.income = roundMoney(entry.income + amt);
      entry.txCount += 1;
    }
  }

  for (const loan of loans) {
    if (!Array.isArray(loan.tags) || loan.tags.length === 0) continue;
    const loanCurr = getLoanCurrency(loan, baseCurrency);
    const rawLeft = loan.installments.reduce(
      (s, i) => s + Math.max(0, i.totalAmount - i.paidAmount),
      0
    );
    const leftBase = convertCurrency(rawLeft, loanCurr, baseCurrency, rates);
    for (const t of loan.tags) {
      const entry = ensure(t);
      entry.loanPending = roundMoney(entry.loanPending + leftBase);
      entry.loanCount += 1;
    }
  }

  return Array.from(map.values()).sort(
    (a, b) =>
      b.expense + b.income + b.loanPending - (a.expense + a.income + a.loanPending)
  );
}

export interface CounterpartyStatementLoanItem {
  loan: Loan;
  currency: CurrencyCode;
  principal: number;
  agreedTotal: number;
  paid: number;
  pending: number;
  nextDueDate: string | null;
  overdueCount: number;
  isSettled: boolean;
}

export interface CounterpartyStatement {
  counterpartyKey: string;
  counterpartyName: string;
  phone?: string;
  loansCount: number;
  activeLoansCount: number;
  receivablePendingBase: number;
  payablePendingBase: number;
  totalPaidBase: number;
  totalPrincipalBase: number;
  overdueInstallmentsCount: number;
  nextDueDate: string | null;
  items: CounterpartyStatementLoanItem[];
}

export function buildCounterpartyStatements(
  loans: Loan[],
  todayISO: string,
  baseCurrency: CurrencyCode = 'USD',
  rates?: ExchangeRates
): CounterpartyStatement[] {
  const groups = new Map<string, CounterpartyStatement>();

  for (const loan of loans) {
    const cleanName = loan.counterparty.trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    const loanCurr = getLoanCurrency(loan, baseCurrency);
    const metrics = getLoanMetrics(loan, todayISO);

    const agreedRaw = loan.installments.reduce((s, i) => s + i.totalAmount, 0);
    const paidRaw = metrics.totalPaid;
    const pendingRaw = metrics.remainingTotalWithInterest;

    const principalBase = convertCurrency(
      loan.principalAmount,
      loanCurr,
      baseCurrency,
      rates
    );
    const paidBase = convertCurrency(paidRaw, loanCurr, baseCurrency, rates);
    const pendingBase = convertCurrency(pendingRaw, loanCurr, baseCurrency, rates);

    let grp = groups.get(key);
    if (!grp) {
      grp = {
        counterpartyKey: key,
        counterpartyName: cleanName,
        phone: loan.phone,
        loansCount: 0,
        activeLoansCount: 0,
        receivablePendingBase: 0,
        payablePendingBase: 0,
        totalPaidBase: 0,
        totalPrincipalBase: 0,
        overdueInstallmentsCount: 0,
        nextDueDate: null,
        items: [],
      };
      groups.set(key, grp);
    }

    if (!grp.phone && loan.phone) grp.phone = loan.phone;
    grp.loansCount += 1;
    if (!metrics.isSettled) grp.activeLoansCount += 1;
    grp.totalPrincipalBase = roundMoney(grp.totalPrincipalBase + principalBase);
    grp.totalPaidBase = roundMoney(grp.totalPaidBase + paidBase);
    if (loan.direction === 'granted') {
      grp.receivablePendingBase = roundMoney(
        grp.receivablePendingBase + pendingBase
      );
    } else {
      grp.payablePendingBase = roundMoney(grp.payablePendingBase + pendingBase);
    }
    grp.overdueInstallmentsCount += metrics.overdueInstallments.length;

    const itemNextDue = metrics.nextDue?.dueDate ?? null;
    if (itemNextDue && (!grp.nextDueDate || itemNextDue < grp.nextDueDate)) {
      grp.nextDueDate = itemNextDue;
    }

    grp.items.push({
      loan,
      currency: loanCurr,
      principal: roundMoney(loan.principalAmount),
      agreedTotal: roundMoney(agreedRaw),
      paid: roundMoney(paidRaw),
      pending: roundMoney(pendingRaw),
      nextDueDate: itemNextDue,
      overdueCount: metrics.overdueInstallments.length,
      isSettled: metrics.isSettled,
    });
  }

  return Array.from(groups.values()).sort(
    (a, b) =>
      b.receivablePendingBase +
      b.payablePendingBase -
      (a.receivablePendingBase + a.payablePendingBase)
  );
}

export function formatCounterpartyStatementText(
  statement: CounterpartyStatement,
  baseCurrency: CurrencyCode,
  todayISO: string
): string {
  const lines: string[] = [
    `ESTADO DE CUENTA · ${statement.counterpartyName.toUpperCase()}`,
    `Fecha de corte: ${formatDateShort(todayISO)}`,
    `----------------------------------------`,
    `Operaciones registradas: ${statement.loansCount} (${statement.activeLoansCount} activas)`,
    `Total abonado/recuperado (eq. ${baseCurrency}): ${formatCurrency(
      statement.totalPaidBase,
      baseCurrency
    )}`,
  ];

  if (statement.receivablePendingBase > 0) {
    lines.push(
      `Saldo pendiente por cobrar: ${formatCurrency(
        statement.receivablePendingBase,
        baseCurrency
      )}`
    );
  }
  if (statement.payablePendingBase > 0) {
    lines.push(
      `Saldo pendiente por pagar: ${formatCurrency(
        statement.payablePendingBase,
        baseCurrency
      )}`
    );
  }
  if (statement.nextDueDate) {
    lines.push(`Próximo vencimiento: ${formatDateShort(statement.nextDueDate)}`);
  }

  lines.push(``, `Detalle de préstamos:`);
  for (const item of statement.items) {
    const dirLabel =
      item.loan.direction === 'granted' ? 'Por cobrar' : 'Por pagar';
    const statusLabel = item.isSettled
      ? 'Liquidado'
      : item.overdueCount > 0
      ? `Vencido (${item.overdueCount} cuota/s)`
      : item.nextDueDate
      ? `Próx: ${formatDateShort(item.nextDueDate)}`
      : 'Al día';
    lines.push(
      `• ${item.loan.title} (${dirLabel}) · Acordado: ${formatCurrency(
        item.agreedTotal,
        item.currency
      )} · Pagado: ${formatCurrency(
        item.paid,
        item.currency
      )} · Pendiente: ${formatCurrency(item.pending, item.currency)} [${statusLabel}]`
    );
  }

  return lines.join('\n');
}

/* ============================================================================
 * PERSONAL FINANCE ANALYTICS:
 * 1. Monthly Burn-up Pace vs Budget
 * 2. Monthly Spend Heatmap + No-Spend Streaks
 * 3. 50 / 30 / 20 Personal Balance
 * 4. Simplified Money Flow Sankey
 * 5. Small / Ant Expenses ("Gastos Hormiga") Detector
 * ============================================================================ */

export interface MonthlyBurnupPoint {
  day: number;
  dateISO: string;
  idealCum: number;
  currentCum: number | null;
  prevMonthCum: number;
}

export interface MonthlyBurnupResult {
  monthISO: string;
  monthLabel: string;
  prevMonthLabel: string;
  displayCurrency: CurrencyCode;
  budgetTarget: number;
  hasExplicitBudgets: boolean;
  spentToDate: number;
  prevMonthTotal: number;
  prevMonthAtSameDay: number;
  idealToDate: number;
  remainingBudget: number;
  remainingDailyAllowance: number;
  daysInMonth: number;
  elapsedDays: number;
  daysRemaining: number;
  points: MonthlyBurnupPoint[];
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function formatMonthLabelES(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return `${MONTH_NAMES_ES[(m - 1) % 12]} ${y}`;
}

export function buildMonthlyBurnupPace(params: {
  state: FinanceState;
  monthISO: string; // YYYY-MM
  todayISO: string;
  accountIdFilter?: string;
}): MonthlyBurnupResult {
  const { state, monthISO, todayISO, accountIdFilter = 'all' } = params;
  const baseCurrency = state.currency;
  const rates = state.exchangeRates;
  const singleAccount =
    accountIdFilter !== 'all'
      ? state.accounts.find((a) => a.id === accountIdFilter)
      : undefined;
  const displayCurrency = singleAccount
    ? getAccountCurrency(singleAccount, baseCurrency)
    : baseCurrency;

  const [yr, mo] = monthISO.split('-').map(Number);
  const safeYear = yr || Number(todayISO.slice(0, 4));
  const safeMonth = mo || Number(todayISO.slice(5, 7));
  const daysInMonth = new Date(safeYear, safeMonth, 0).getDate();

  const prevDate = new Date(safeYear, safeMonth - 2, 1);
  const prevMonthISO = `${prevDate.getFullYear()}-${String(
    prevDate.getMonth() + 1
  ).padStart(2, '0')}`;
  const prevDaysInMonth = new Date(
    prevDate.getFullYear(),
    prevDate.getMonth() + 1,
    0
  ).getDate();

  const todayYM = todayISO.slice(0, 7);
  const todayDay = Number(todayISO.slice(8, 10)) || daysInMonth;
  const elapsedDays =
    monthISO === todayYM
      ? Math.min(daysInMonth, Math.max(1, todayDay))
      : monthISO < todayYM
      ? daysInMonth
      : 1;
  const daysRemaining = Math.max(0, daysInMonth - elapsedDays);

  const currByDay = new Array<number>(daysInMonth + 1).fill(0);
  const prevByDay = new Array<number>(prevDaysInMonth + 1).fill(0);

  for (const tx of state.transactions) {
    if (tx.isTransfer || tx.type !== 'expense' || !tx.date) continue;
    if (accountIdFilter !== 'all' && tx.accountId !== accountIdFilter) continue;

    const txCurr = tx.currency ?? (singleAccount?.currency ?? baseCurrency);
    const amt = singleAccount
      ? convertCurrency(tx.amount, txCurr, displayCurrency, rates)
      : getTxAmountInBase(tx, state.accounts, baseCurrency, rates);

    const txYM = tx.date.slice(0, 7);
    const dayNum = Number(tx.date.slice(8, 10));
    if (txYM === monthISO && dayNum >= 1 && dayNum <= daysInMonth) {
      currByDay[dayNum] += amt;
    } else if (
      txYM === prevMonthISO &&
      dayNum >= 1 &&
      dayNum <= prevDaysInMonth
    ) {
      prevByDay[dayNum] += amt;
    }
  }

  let prevMonthTotal = 0;
  for (let d = 1; d <= prevDaysInMonth; d++) prevMonthTotal += prevByDay[d];
  prevMonthTotal = roundMoney(prevMonthTotal);

  const explicitBudgetsSum = state.budgets.reduce(
    (s, b) => s + Math.max(0, b.monthlyLimit),
    0
  );
  const hasExplicitBudgets = !singleAccount && explicitBudgetsSum > 0;
  const rawTotalCurr = currByDay.reduce((s, v) => s + v, 0);
  const budgetTarget = roundMoney(
    hasExplicitBudgets
      ? convertCurrency(explicitBudgetsSum, baseCurrency, displayCurrency, rates)
      : prevMonthTotal > 0
      ? prevMonthTotal
      : Math.max(rawTotalCurr * 1.1, 100)
  );

  const points: MonthlyBurnupPoint[] = [];
  let runCurr = 0;
  let runPrev = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    runCurr += currByDay[d] ?? 0;
    if (d <= prevDaysInMonth) {
      runPrev += prevByDay[d] ?? 0;
    }
    const isFuture = monthISO === todayYM ? d > elapsedDays : monthISO > todayYM;
    points.push({
      day: d,
      dateISO: `${monthISO}-${String(d).padStart(2, '0')}`,
      idealCum: roundMoney((budgetTarget / daysInMonth) * d),
      currentCum: isFuture ? null : roundMoney(runCurr),
      prevMonthCum: roundMoney(runPrev),
    });
  }

  const spentToDate = roundMoney(
    points[Math.max(0, elapsedDays - 1)]?.currentCum ?? 0
  );
  const prevMonthAtSameDay = roundMoney(
    points[Math.max(0, elapsedDays - 1)]?.prevMonthCum ?? 0
  );
  const idealToDate = roundMoney((budgetTarget / daysInMonth) * elapsedDays);
  const remainingBudget = roundMoney(budgetTarget - spentToDate);
  const remainingDailyAllowance =
    daysRemaining > 0
      ? roundMoney(Math.max(0, remainingBudget) / daysRemaining)
      : Math.max(0, remainingBudget);

  return {
    monthISO,
    monthLabel: formatMonthLabelES(monthISO),
    prevMonthLabel: formatMonthLabelES(prevMonthISO),
    displayCurrency,
    budgetTarget,
    hasExplicitBudgets,
    spentToDate,
    prevMonthTotal,
    prevMonthAtSameDay,
    idealToDate,
    remainingBudget,
    remainingDailyAllowance,
    daysInMonth,
    elapsedDays,
    daysRemaining,
    points,
  };
}

export interface SpendHeatmapCell {
  day: number;
  dateISO: string;
  amount: number;
  txCount: number;
  intensity: 0 | 1 | 2 | 3 | 4;
  isFuture: boolean;
}

export interface SpendHeatmapResult {
  monthISO: string;
  monthLabel: string;
  displayCurrency: CurrencyCode;
  leadingEmptySlots: number; // Monday-first (0..6)
  noSpendDaysCount: number;
  activeDaysChecked: number;
  longestNoSpendStreak: number;
  currentNoSpendStreak: number;
  maxDailySpend: number;
  avgDailySpend: number;
  highestDay: { dateISO: string; amount: number } | null;
  cells: SpendHeatmapCell[];
}

export function buildSpendHeatmap(params: {
  state: FinanceState;
  monthISO: string;
  todayISO: string;
  accountIdFilter?: string;
}): SpendHeatmapResult {
  const { state, monthISO, todayISO, accountIdFilter = 'all' } = params;
  const baseCurrency = state.currency;
  const rates = state.exchangeRates;
  const singleAccount =
    accountIdFilter !== 'all'
      ? state.accounts.find((a) => a.id === accountIdFilter)
      : undefined;
  const displayCurrency = singleAccount
    ? getAccountCurrency(singleAccount, baseCurrency)
    : baseCurrency;

  const [yr, mo] = monthISO.split('-').map(Number);
  const safeYear = yr || Number(todayISO.slice(0, 4));
  const safeMonth = mo || Number(todayISO.slice(5, 7));
  const daysInMonth = new Date(safeYear, safeMonth, 0).getDate();
  const firstJsDay = new Date(safeYear, safeMonth - 1, 1).getDay(); // 0=Sun..6=Sat
  const leadingEmptySlots = (firstJsDay + 6) % 7; // Monday=0..Sunday=6

  const amtByDay = new Array<number>(daysInMonth + 1).fill(0);
  const cntByDay = new Array<number>(daysInMonth + 1).fill(0);

  for (const tx of state.transactions) {
    if (tx.isTransfer || tx.type !== 'expense' || !tx.date) continue;
    if (accountIdFilter !== 'all' && tx.accountId !== accountIdFilter) continue;
    if (!tx.date.startsWith(monthISO)) continue;
    const day = Number(tx.date.slice(8, 10));
    if (day < 1 || day > daysInMonth) continue;
    const txCurr = tx.currency ?? (singleAccount?.currency ?? baseCurrency);
    const amt = singleAccount
      ? convertCurrency(tx.amount, txCurr, displayCurrency, rates)
      : getTxAmountInBase(tx, state.accounts, baseCurrency, rates);
    amtByDay[day] += amt;
    cntByDay[day] += 1;
  }

  let maxDailySpend = 0;
  let totalMonthSpend = 0;
  let highestDay: { dateISO: string; amount: number } | null = null;
  for (let d = 1; d <= daysInMonth; d++) {
    const val = roundMoney(amtByDay[d]);
    amtByDay[d] = val;
    totalMonthSpend += val;
    if (val > maxDailySpend) {
      maxDailySpend = val;
      highestDay = {
        dateISO: `${monthISO}-${String(d).padStart(2, '0')}`,
        amount: val,
      };
    }
  }

  let noSpendDaysCount = 0;
  let activeDaysChecked = 0;
  let longestNoSpendStreak = 0;
  let runningStreak = 0;

  const cells: SpendHeatmapCell[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dateISO = `${monthISO}-${String(d).padStart(2, '0')}`;
    const isFuture = dateISO > todayISO;
    const val = amtByDay[d];

    let intensity: 0 | 1 | 2 | 3 | 4 = 0;
    if (val > 0 && maxDailySpend > 0) {
      const ratio = val / maxDailySpend;
      intensity = ratio >= 0.75 ? 4 : ratio >= 0.45 ? 3 : ratio >= 0.2 ? 2 : 1;
    }

    if (!isFuture) {
      activeDaysChecked += 1;
      if (val === 0) {
        noSpendDaysCount += 1;
        runningStreak += 1;
        if (runningStreak > longestNoSpendStreak) {
          longestNoSpendStreak = runningStreak;
        }
      } else {
        runningStreak = 0;
      }
    }

    cells.push({
      day: d,
      dateISO,
      amount: val,
      txCount: cntByDay[d],
      intensity,
      isFuture,
    });
  }

  return {
    monthISO,
    monthLabel: formatMonthLabelES(monthISO),
    displayCurrency,
    leadingEmptySlots,
    noSpendDaysCount,
    activeDaysChecked,
    longestNoSpendStreak,
    currentNoSpendStreak: runningStreak,
    maxDailySpend: roundMoney(maxDailySpend),
    avgDailySpend:
      activeDaysChecked > 0
        ? roundMoney(totalMonthSpend / activeDaysChecked)
        : 0,
    highestDay,
    cells,
  };
}

export interface Rule503020CategoryItem {
  category: string;
  amount: number;
}

export interface Rule503020Summary {
  displayCurrency: CurrencyCode;
  baseTotal: number; // income if > 0, else total expenses
  hasIncomeBase: boolean;
  needsAmount: number;
  wantsAmount: number;
  savingsAmount: number;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  statusLabel: string;
  needsCategories: Rule503020CategoryItem[];
  wantsCategories: Rule503020CategoryItem[];
}

const NEEDS_CATEGORIES = new Set<string>([
  'Vivienda y Servicios',
  'Alimentación',
  'Transporte',
  'Salud y Seguros',
  'Pago de Préstamos',
  'Operación y Negocio',
]);

export function buildRule503020Summary(params: {
  transactions: Transaction[]; // normalized to displayCurrency, operational
  displayCurrency: CurrencyCode;
  customCategories?: CustomCategory[];
}): Rule503020Summary {
  const { transactions, displayCurrency, customCategories } = params;
  const customBucketMap = new Map<string, 'needs' | 'wants'>();
  for (const cat of customCategories ?? []) {
    if (cat.type === 'expense' && cat.rule503020Bucket) {
      customBucketMap.set(cat.name.trim().toLowerCase(), cat.rule503020Bucket);
    }
  }

  let income = 0;
  let needsAmount = 0;
  let wantsAmount = 0;
  const needsMap = new Map<string, number>();
  const wantsMap = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.isTransfer) continue;
    if (tx.type === 'income') {
      income += tx.amount;
      continue;
    }
    const customBucket = customBucketMap.get(tx.category.trim().toLowerCase());
    const isNeeds = customBucket
      ? customBucket === 'needs'
      : NEEDS_CATEGORIES.has(tx.category);

    if (isNeeds) {
      needsAmount += tx.amount;
      needsMap.set(tx.category, (needsMap.get(tx.category) ?? 0) + tx.amount);
    } else {
      wantsAmount += tx.amount;
      wantsMap.set(tx.category, (wantsMap.get(tx.category) ?? 0) + tx.amount);
    }
  }

  income = roundMoney(income);
  needsAmount = roundMoney(needsAmount);
  wantsAmount = roundMoney(wantsAmount);
  const totalExp = roundMoney(needsAmount + wantsAmount);
  const savingsAmount = income > 0 ? roundMoney(Math.max(0, income - totalExp)) : 0;
  const hasIncomeBase = income > 0;
  const baseTotal = hasIncomeBase ? income : totalExp;

  const pct = (v: number) =>
    baseTotal > 0 ? Math.round((v / baseTotal) * 1000) / 10 : 0;

  const needsPct = pct(needsAmount);
  const wantsPct = pct(wantsAmount);
  const savingsPct = pct(savingsAmount);

  let statusLabel = 'Sin movimientos suficientes';
  if (baseTotal > 0) {
    if (!hasIncomeBase) {
      statusLabel = 'Solo egresos registrados en el periodo';
    } else if (savingsPct >= 20 && needsPct <= 55 && wantsPct <= 35) {
      statusLabel = 'Balance saludable (cumple meta de ahorro)';
    } else if (needsPct > 60) {
      statusLabel = 'Gastos esenciales altos (>60%)';
    } else if (wantsPct > 35) {
      statusLabel = 'Estilo de vida por encima del 30%';
    } else if (savingsPct < 15) {
      statusLabel = 'Margen de ahorro ajustado (<15%)';
    } else {
      statusLabel = 'Distribución cercana al ideal';
    }
  }

  const toSorted = (m: Map<string, number>): Rule503020CategoryItem[] =>
    Array.from(m.entries())
      .map(([category, amount]) => ({ category, amount: roundMoney(amount) }))
      .sort((a, b) => b.amount - a.amount);

  return {
    displayCurrency,
    baseTotal,
    hasIncomeBase,
    needsAmount,
    wantsAmount,
    savingsAmount,
    needsPct,
    wantsPct,
    savingsPct,
    statusLabel,
    needsCategories: toSorted(needsMap),
    wantsCategories: toSorted(wantsMap),
  };
}

export interface SankeyNodeItem {
  id: string;
  label: string;
  amount: number;
  pct: number;
  color: string;
}

export interface MoneyFlowSankeyData {
  displayCurrency: CurrencyCode;
  totalFlow: number;
  totalIncome: number;
  totalExpense: number;
  sources: SankeyNodeItem[];
  targets: SankeyNodeItem[];
}

export function buildMoneyFlowSankey(params: {
  transactions: Transaction[]; // normalized to displayCurrency, operational
  displayCurrency: CurrencyCode;
  customCategories?: CustomCategory[];
}): MoneyFlowSankeyData {
  const { transactions, displayCurrency, customCategories = [] } = params;
  const customBucketByName = new Map<string, 'needs' | 'wants'>();
  for (const cat of customCategories) {
    if (cat.type === 'expense' && cat.rule503020Bucket) {
      customBucketByName.set(cat.name.toLowerCase(), cat.rule503020Bucket);
    }
  }
  const sourceMap = new Map<string, number>();
  let totalIncome = 0;

  let fixedNeeds = 0;
  let lifestyle = 0;
  let subscriptions = 0;
  let debtPayments = 0;

  for (const tx of transactions) {
    if (tx.isTransfer) continue;
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      sourceMap.set(tx.category, (sourceMap.get(tx.category) ?? 0) + tx.amount);
    } else {
      if (tx.category === 'Suscripciones') {
        subscriptions += tx.amount;
      } else if (tx.category === 'Pago de Préstamos') {
        debtPayments += tx.amount;
      } else {
        const customBucket = customBucketByName.get(tx.category.toLowerCase());
        const isNeed = customBucket
          ? customBucket === 'needs'
          : NEEDS_CATEGORIES.has(tx.category);
        if (isNeed) {
          fixedNeeds += tx.amount;
        } else {
          lifestyle += tx.amount;
        }
      }
    }
  }

  totalIncome = roundMoney(totalIncome);
  fixedNeeds = roundMoney(fixedNeeds);
  lifestyle = roundMoney(lifestyle);
  subscriptions = roundMoney(subscriptions);
  debtPayments = roundMoney(debtPayments);
  const totalExpense = roundMoney(
    fixedNeeds + lifestyle + subscriptions + debtPayments
  );
  const netSavings = roundMoney(Math.max(0, totalIncome - totalExpense));
  const totalFlow = Math.max(totalIncome, totalExpense);

  const SOURCE_COLORS = ['#10B981', '#06B6D4', '#22C55E', '#3B82F6', '#64748B'];
  const sortedSources = Array.from(sourceMap.entries()).sort((a, b) => b[1] - a[1]);
  const topSources = sortedSources.slice(0, 4);
  const otherSourcesSum = sortedSources
    .slice(4)
    .reduce((sum, [, val]) => sum + val, 0);

  const sources: SankeyNodeItem[] = topSources.map(([label, amount], idx) => ({
    id: `src-${idx}`,
    label,
    amount: roundMoney(amount),
    pct: totalFlow > 0 ? Math.round((amount / totalFlow) * 1000) / 10 : 0,
    color: SOURCE_COLORS[idx % SOURCE_COLORS.length],
  }));
  if (otherSourcesSum > 0) {
    sources.push({
      id: 'src-other',
      label: 'Otras fuentes',
      amount: roundMoney(otherSourcesSum),
      pct:
        totalFlow > 0
          ? Math.round((otherSourcesSum / totalFlow) * 1000) / 10
          : 0,
      color: '#64748B',
    });
  }
  if (totalExpense > totalIncome && totalExpense > 0) {
    const deficit = roundMoney(totalExpense - totalIncome);
    sources.push({
      id: 'src-reserve',
      label: 'Reserva / Saldo previo',
      amount: deficit,
      pct: Math.round((deficit / totalFlow) * 1000) / 10,
      color: '#F59E0B',
    });
  }

  const rawTargets: Array<{
    id: string;
    label: string;
    amount: number;
    color: string;
  }> = [
    {
      id: 'tgt-needs',
      label: 'Necesidades y Hogar',
      amount: fixedNeeds,
      color: '#4F46E5',
    },
    {
      id: 'tgt-life',
      label: 'Estilo de Vida',
      amount: lifestyle,
      color: '#EC4899',
    },
    {
      id: 'tgt-subs',
      label: 'Suscripciones',
      amount: subscriptions,
      color: '#8B5CF6',
    },
    {
      id: 'tgt-debt',
      label: 'Pago de Deudas',
      amount: debtPayments,
      color: '#F59E0B',
    },
    {
      id: 'tgt-save',
      label: 'Ahorro / Excedente',
      amount: netSavings,
      color: '#10B981',
    },
  ];

  const targets: SankeyNodeItem[] = rawTargets
    .filter((t) => t.amount > 0)
    .map((t) => ({
      ...t,
      pct: totalFlow > 0 ? Math.round((t.amount / totalFlow) * 1000) / 10 : 0,
    }));

  return {
    displayCurrency,
    totalFlow: roundMoney(totalFlow),
    totalIncome,
    totalExpense,
    sources,
    targets,
  };
}

export interface AntExpenseGroup {
  key: string;
  label: string;
  category: string;
  count: number;
  total: number;
  average: number;
  annualized: number;
}

export interface SmallExpensesReport {
  threshold: number;
  displayCurrency: CurrencyCode;
  smallTxCount: number;
  totalSmallSpend: number;
  totalAllExpenses: number;
  pctOfTotalExpenses: number;
  annualizedImpact: number;
  groups: AntExpenseGroup[];
}

export function buildSmallExpensesReport(params: {
  transactions: Transaction[]; // normalized to displayCurrency, operational
  threshold: number;
  spanDays: number;
  displayCurrency: CurrencyCode;
}): SmallExpensesReport {
  const { transactions, threshold, spanDays, displayCurrency } = params;
  const safeSpan = Math.max(1, spanDays);
  const annualFactor = 365 / Math.max(28, safeSpan);

  let totalAllExpenses = 0;
  let totalSmallSpend = 0;
  let smallTxCount = 0;
  const groups = new Map<
    string,
    { label: string; category: string; count: number; total: number }
  >();

  for (const tx of transactions) {
    if (tx.isTransfer || tx.type !== 'expense') continue;
    totalAllExpenses += tx.amount;
    if (tx.amount <= threshold) {
      smallTxCount += 1;
      totalSmallSpend += tx.amount;
      const cleanLabel = tx.description.trim() || tx.category;
      const key = cleanLabel.toLowerCase().replace(/\s+/g, ' ').slice(0, 32);
      const cur = groups.get(key) ?? {
        label: cleanLabel,
        category: tx.category,
        count: 0,
        total: 0,
      };
      cur.count += 1;
      cur.total += tx.amount;
      groups.set(key, cur);
    }
  }

  totalAllExpenses = roundMoney(totalAllExpenses);
  totalSmallSpend = roundMoney(totalSmallSpend);

  const sortedGroups: AntExpenseGroup[] = Array.from(groups.entries())
    .map(([key, g]) => ({
      key,
      label: g.label,
      category: g.category,
      count: g.count,
      total: roundMoney(g.total),
      average: roundMoney(g.total / g.count),
      annualized: roundMoney(g.total * annualFactor),
    }))
    .sort((a, b) => b.total - a.total || b.count - a.count)
    .slice(0, 8);

  return {
    threshold,
    displayCurrency,
    smallTxCount,
    totalSmallSpend,
    totalAllExpenses,
    pctOfTotalExpenses:
      totalAllExpenses > 0
        ? Math.round((totalSmallSpend / totalAllExpenses) * 1000) / 10
        : 0,
    annualizedImpact: roundMoney(totalSmallSpend * annualFactor),
    groups: sortedGroups,
  };
}

