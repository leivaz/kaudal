import {
  AlertSettings,
  AmortizationType,
  CategoryBudget,
  CurrencyCode,
  ExchangeRates,
  FinancialAccount,
  FinancialAlert,
  FinanceState,
  Loan,
  LoanInstallment,
  PaymentFrequency,
  RecurringCycle,
  Subscription,
  SubscriptionCycle,
  Transaction,
} from '../types/finance';

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; locale: string; label: string }
> = {
  USD: { symbol: '$', locale: 'en-US', label: 'USD ($)' },
  NIO: { symbol: 'C$', locale: 'es-NI', label: 'NIO (C$)' },
};

export const DEFAULT_EXCHANGE_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  NIO: 36.62,
};

export function getExchangeRatesMap(
  custom?: ExchangeRates
): Record<CurrencyCode, number> {
  const map: Record<CurrencyCode, number> = { ...DEFAULT_EXCHANGE_RATES };
  if (custom) {
    (Object.keys(DEFAULT_EXCHANGE_RATES) as CurrencyCode[]).forEach((code) => {
      const val = Number(custom[code]);
      if (Number.isFinite(val) && val > 0) {
        map[code] = code === 'USD' ? 1 : val;
      }
    });
  }
  return map;
}

export function convertCurrency(
  amount: number,
  from: CurrencyCode | undefined,
  to: CurrencyCode,
  rates?: ExchangeRates
): number {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const source = from ?? to;
  if (source === to) return roundMoney(safeAmount);
  const map = getExchangeRatesMap(rates);
  const fromRate = map[source] || 1;
  const toRate = map[to] || 1;
  return roundMoney((safeAmount / fromRate) * toRate);
}

export function getAccountCurrency(
  account: FinancialAccount | undefined,
  fallback: CurrencyCode
): CurrencyCode {
  return account?.currency ?? fallback;
}

export function getLoanCurrency(
  loan: Loan,
  fallback: CurrencyCode
): CurrencyCode {
  return loan.currency ?? fallback;
}

export function getTransactionCurrency(
  tx: Transaction,
  accounts: FinancialAccount[],
  fallback: CurrencyCode
): CurrencyCode {
  if (tx.currency) return tx.currency;
  if (tx.accountId) {
    const acc = accounts.find((a) => a.id === tx.accountId);
    if (acc?.currency) return acc.currency;
  }
  return fallback;
}

export function getAccountBalanceInBase(
  account: FinancialAccount,
  baseCurrency: CurrencyCode,
  rates?: ExchangeRates
): number {
  return convertCurrency(
    account.balance || 0,
    account.currency ?? baseCurrency,
    baseCurrency,
    rates
  );
}

export function getTxAmountInBase(
  tx: Transaction,
  accounts: FinancialAccount[],
  baseCurrency: CurrencyCode,
  rates?: ExchangeRates
): number {
  const txCurr = getTransactionCurrency(tx, accounts, baseCurrency);
  return convertCurrency(tx.amount, txCurr, baseCurrency, rates);
}

export function formatCurrency(
  amount: number,
  currency: CurrencyCode = 'USD',
  compact = false
): string {
  const safeCurrency: CurrencyCode = CURRENCY_META[currency] ? currency : 'USD';
  const meta = CURRENCY_META[safeCurrency];
  const safeVal = Number.isFinite(amount) ? amount : 0;

  if (compact && Math.abs(safeVal) >= 1000000) {
    return `${meta.symbol}${(safeVal / 1000000).toFixed(2)}M`;
  }

  try {
    return new Intl.NumberFormat(meta.locale, {
      style: 'currency',
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeVal);
  } catch {
    return `${meta.symbol}${safeVal.toFixed(2)}`;
  }
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addPeriodToDate(
  isoDate: string,
  frequency: PaymentFrequency,
  stepIndex: number
): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const base = new Date(y, (m || 1) - 1, d || 1);

  if (frequency === 'monthly') {
    const targetMonth = base.getMonth() + stepIndex;
    const result = new Date(base.getFullYear(), targetMonth, 1);
    const maxDay = new Date(
      result.getFullYear(),
      result.getMonth() + 1,
      0
    ).getDate();
    result.setDate(Math.min(base.getDate(), maxDay));
    return toISODate(result);
  }

  const days = frequency === 'biweekly' ? 14 * stepIndex : 7 * stepIndex;
  base.setDate(base.getDate() + days);
  return toISODate(base);
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDays(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  const from = new Date(fy, fm - 1, fd);
  const to = new Date(ty, tm - 1, td);
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

export function getPeriodsPerYear(frequency: PaymentFrequency): number {
  if (frequency === 'monthly') return 12;
  if (frequency === 'biweekly') return 26;
  return 52;
}

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function getMonthlyEquivalent(
  amount: number,
  cycle: SubscriptionCycle
): number {
  if (cycle === 'yearly') return roundMoney(amount / 12);
  if (cycle === 'weekly') return roundMoney(amount * 4.333);
  return roundMoney(amount);
}

export function advanceSubscriptionDate(
  currentISO: string,
  cycle: SubscriptionCycle,
  billingDay: number
): string {
  const [y, m, d] = currentISO.split('-').map(Number);
  const safeDay = Math.min(31, Math.max(1, Math.floor(billingDay || d || 1)));

  if (cycle === 'weekly') {
    const dt = new Date(y, (m || 1) - 1, d || 1);
    dt.setDate(dt.getDate() + 7);
    return toISODate(dt);
  }

  if (cycle === 'yearly') {
    const targetYear = (y || new Date().getFullYear()) + 1;
    const targetMonth = (m || 1) - 1;
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    return toISODate(new Date(targetYear, targetMonth, Math.min(safeDay, maxDay)));
  }

  // Monthly
  const baseDate = new Date(y, m || 1, 1);
  const targetYear = baseDate.getFullYear();
  const targetMonth = baseDate.getMonth();
  const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  return toISODate(new Date(targetYear, targetMonth, Math.min(safeDay, maxDay)));
}

export function advanceRecurringRuleDate(
  currentISO: string,
  cycle: RecurringCycle,
  billingDay: number
): string {
  const [y, m, d] = currentISO.split('-').map(Number);
  const safeDay = Math.min(31, Math.max(1, Math.floor(billingDay || d || 1)));

  if (cycle === 'weekly') {
    const dt = new Date(y, (m || 1) - 1, d || 1);
    dt.setDate(dt.getDate() + 7);
    return toISODate(dt);
  }
  if (cycle === 'biweekly') {
    const dt = new Date(y, (m || 1) - 1, d || 1);
    dt.setDate(dt.getDate() + 14);
    return toISODate(dt);
  }
  const baseDate = new Date(y, m || 1, 1);
  const targetYear = baseDate.getFullYear();
  const targetMonth = baseDate.getMonth();
  const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  return toISODate(new Date(targetYear, targetMonth, Math.min(safeDay, maxDay)));
}

export function generateAmortizationSchedule(params: {
  loanId: string;
  principal: number;
  annualInterestRate: number;
  termCount: number;
  frequency: PaymentFrequency;
  amortizationType: AmortizationType;
  firstPaymentDate: string;
}): LoanInstallment[] {
  const {
    loanId,
    principal,
    annualInterestRate,
    termCount,
    frequency,
    amortizationType,
    firstPaymentDate,
  } = params;

  const n = Math.max(1, Math.floor(termCount));
  const periodsPerYear = getPeriodsPerYear(frequency);
  const ratePerPeriod = annualInterestRate / 100 / periodsPerYear;
  const installments: LoanInstallment[] = [];

  let balance = principal;

  if (amortizationType === 'french') {
    const fixedPayment =
      ratePerPeriod === 0
        ? principal / n
        : (principal * ratePerPeriod) / (1 - Math.pow(1 + ratePerPeriod, -n));

    for (let i = 0; i < n; i++) {
      const interest = roundMoney(balance * ratePerPeriod);
      let principalPart = roundMoney(fixedPayment - interest);
      if (i === n - 1 || principalPart > balance) {
        principalPart = roundMoney(balance);
      }
      const totalAmount = roundMoney(principalPart + interest);
      balance = Math.max(0, roundMoney(balance - principalPart));

      installments.push({
        id: `${loanId}-inst-${i + 1}`,
        installmentNumber: i + 1,
        dueDate: addPeriodToDate(firstPaymentDate, frequency, i),
        principal: principalPart,
        interest,
        totalAmount,
        paidAmount: 0,
        remainingBalanceAfter: balance,
        status: 'pending',
      });
    }
  } else if (amortizationType === 'german') {
    const fixedPrincipal = roundMoney(principal / n);
    for (let i = 0; i < n; i++) {
      const interest = roundMoney(balance * ratePerPeriod);
      const principalPart =
        i === n - 1 ? roundMoney(balance) : Math.min(fixedPrincipal, balance);
      const totalAmount = roundMoney(principalPart + interest);
      balance = Math.max(0, roundMoney(balance - principalPart));

      installments.push({
        id: `${loanId}-inst-${i + 1}`,
        installmentNumber: i + 1,
        dueDate: addPeriodToDate(firstPaymentDate, frequency, i),
        principal: principalPart,
        interest,
        totalAmount,
        paidAmount: 0,
        remainingBalanceAfter: balance,
        status: 'pending',
      });
    }
  } else {
    // Simple interest distributed evenly
    const years = n / periodsPerYear;
    const totalInterest = roundMoney(principal * (annualInterestRate / 100) * years);
    const interestPerInst = roundMoney(totalInterest / n);
    const principalPerInst = roundMoney(principal / n);

    for (let i = 0; i < n; i++) {
      const principalPart =
        i === n - 1 ? roundMoney(balance) : Math.min(principalPerInst, balance);
      const totalAmount = roundMoney(principalPart + interestPerInst);
      balance = Math.max(0, roundMoney(balance - principalPart));

      installments.push({
        id: `${loanId}-inst-${i + 1}`,
        installmentNumber: i + 1,
        dueDate: addPeriodToDate(firstPaymentDate, frequency, i),
        principal: principalPart,
        interest: interestPerInst,
        totalAmount,
        paidAmount: 0,
        remainingBalanceAfter: balance,
        status: 'pending',
      });
    }
  }

  return installments;
}

export function getLoanMetrics(loan: Loan, todayISO: string) {
  const paidInstallments = loan.installments.filter((i) => i.status === 'paid');
  const unpaidInstallments = loan.installments.filter((i) => i.status !== 'paid');

  const totalScheduled = loan.installments.reduce((s, i) => s + i.totalAmount, 0);
  const totalPaid = loan.installments.reduce((s, i) => s + i.paidAmount, 0) + loan.extraPrepaymentsTotal;

  // Remaining principal is sum of unpaid principals proportionally adjusted for partial payments
  const remainingPrincipal = unpaidInstallments.reduce((sum, inst) => {
    if (inst.status === 'partial' && inst.totalAmount > 0) {
      const ratioPaid = Math.min(1, inst.paidAmount / inst.totalAmount);
      return sum + inst.principal * (1 - ratioPaid);
    }
    return sum + inst.principal;
  }, 0);

  const remainingTotalWithInterest = unpaidInstallments.reduce(
    (sum, inst) => sum + Math.max(0, inst.totalAmount - inst.paidAmount),
    0
  );

  const remainingInterest = Math.max(
    0,
    roundMoney(remainingTotalWithInterest - remainingPrincipal)
  );

  const overdueInstallments = unpaidInstallments.filter(
    (inst) => diffDays(inst.dueDate, todayISO) > loan.graceDays
  );

  const nextDue = unpaidInstallments[0] ?? null;
  const progressPct =
    loan.principalAmount > 0
      ? Math.min(
          100,
          Math.max(
            0,
            ((loan.principalAmount - remainingPrincipal) / loan.principalAmount) * 100
          )
        )
      : 100;

  return {
    paidCount: paidInstallments.length,
    totalCount: loan.installments.length,
    remainingPrincipal: roundMoney(remainingPrincipal),
    remainingInterest: roundMoney(remainingInterest),
    remainingTotalWithInterest: roundMoney(remainingTotalWithInterest),
    totalScheduled: roundMoney(totalScheduled),
    totalPaid: roundMoney(totalPaid),
    overdueInstallments,
    overdueAmount: roundMoney(
      overdueInstallments.reduce(
        (s, i) => s + Math.max(0, i.totalAmount - i.paidAmount),
        0
      )
    ),
    nextDue,
    isSettled: unpaidInstallments.length === 0 || remainingPrincipal <= 0.01,
    progressPct,
  };
}

/**
 * Applies a payment to a specific installment or an extraordinary capital prepayment.
 * Returns updated Loan + interest saved if prepayment was applied.
 */
export function applyLoanPayment(params: {
  loan: Loan;
  installmentId: string;
  amount: number;
  paymentDate: string;
  applyExtraToPrincipal: boolean;
  accountId?: string;
  note?: string;
  receiptDataUrl?: string;
}): { updatedLoan: Loan; interestSaved: number } {
  const {
    loan,
    installmentId,
    amount,
    paymentDate,
    applyExtraToPrincipal,
    accountId,
    note,
    receiptDataUrl,
  } = params;

  const clone: Loan = {
    ...loan,
    installments: loan.installments.map((i) => ({
      ...i,
      payments: Array.isArray(i.payments) ? [...i.payments] : [],
    })),
  };

  const targetIdx = clone.installments.findIndex((i) => i.id === installmentId);
  if (targetIdx === -1) return { updatedLoan: clone, interestSaved: 0 };

  const makeEntry = (
    paidAmt: number,
    suffix: string,
    fallbackNote?: string,
    attachReceipt = false
  ) => {
    const cleanNote = note?.trim() || fallbackNote;
    return {
      id: `lpay-${Date.now()}-${suffix}`,
      date: paymentDate,
      amount: roundMoney(paidAmt),
      ...(accountId ? { accountId } : {}),
      ...(cleanNote ? { note: cleanNote.slice(0, 140) } : {}),
      ...(attachReceipt && receiptDataUrl ? { receiptDataUrl } : {}),
    };
  };

  const target = clone.installments[targetIdx];
  const dueLeft = Math.max(0, roundMoney(target.totalAmount - target.paidAmount));
  let interestSaved = 0;

  if (amount <= dueLeft + 0.01 || clone.installments.length === 1) {
    const applied = roundMoney(Math.max(0, amount));
    const extraOverpaid = Math.max(0, roundMoney(applied - dueLeft));
    if (extraOverpaid > 0) {
      target.interest = roundMoney(target.interest + extraOverpaid);
      target.totalAmount = roundMoney(target.totalAmount + extraOverpaid);
    }
    if (applied > 0) {
      target.payments = [
        ...(target.payments ?? []),
        makeEntry(
          applied,
          '1',
          extraOverpaid > 0 ? 'Incluye interés / excedente adicional' : undefined,
          true
        ),
      ];
    }
    target.paidAmount = roundMoney(target.paidAmount + applied);
    target.paidDate = paymentDate;
    target.status =
      target.paidAmount >= target.totalAmount - 0.01 ? 'paid' : 'partial';
    return { updatedLoan: clone, interestSaved: 0 };
  }

  // Pays full target installment + surplus
  if (dueLeft > 0) {
    target.payments = [
      ...(target.payments ?? []),
      makeEntry(dueLeft, '0', undefined, true),
    ];
  }
  target.paidAmount = target.totalAmount;
  target.paidDate = paymentDate;
  target.status = 'paid';
  let surplus = roundMoney(amount - dueLeft);

  if (applyExtraToPrincipal && surplus > 0) {
    const unpaid = clone.installments.filter((i) => i.status !== 'paid');
    const oldRemainingInterest = unpaid.reduce((s, i) => s + i.interest, 0);
    const currentPrincipalLeft = unpaid.reduce((s, i) => {
      if (i.status === 'partial' && i.totalAmount > 0) {
        return s + i.principal * (1 - i.paidAmount / i.totalAmount);
      }
      return s + i.principal;
    }, 0);

    const newPrincipalLeft = Math.max(
      0,
      roundMoney(currentPrincipalLeft - surplus)
    );
    clone.extraPrepaymentsTotal = roundMoney(
      clone.extraPrepaymentsTotal + surplus
    );

    if (newPrincipalLeft <= 0.01) {
      clone.installments = clone.installments.filter((i) => i.status === 'paid');
      interestSaved = roundMoney(oldRemainingInterest);
      return { updatedLoan: clone, interestSaved };
    }

    const periodsPerYear = getPeriodsPerYear(clone.frequency);
    const r = clone.annualInterestRate / 100 / periodsPerYear;
    const referencePayment = unpaid[0]?.totalAmount ?? target.totalAmount;

    const paidList = clone.installments.filter((i) => i.status === 'paid');
    const nextStartNum =
      paidList.length > 0
        ? paidList[paidList.length - 1].installmentNumber + 1
        : 1;
    const firstUnpaidDate =
      unpaid[0]?.dueDate ?? addPeriodToDate(paymentDate, clone.frequency, 1);

    const newUnpaid: LoanInstallment[] = [];
    let bal = newPrincipalLeft;
    let step = 0;

    while (bal > 0.01 && step < 360) {
      const interest =
        clone.amortizationType === 'simple'
          ? roundMoney(unpaid[step]?.interest ?? bal * r)
          : roundMoney(bal * r);
      let principalPart = roundMoney(
        Math.max(referencePayment - interest, bal * 0.02)
      );
      if (principalPart >= bal) {
        principalPart = roundMoney(bal);
      }
      const totalAmount = roundMoney(principalPart + interest);
      bal = Math.max(0, roundMoney(bal - principalPart));

      newUnpaid.push({
        id: `${clone.id}-inst-pre-${nextStartNum + step}`,
        installmentNumber: nextStartNum + step,
        dueDate: addPeriodToDate(firstUnpaidDate, clone.frequency, step),
        principal: principalPart,
        interest,
        totalAmount,
        paidAmount: 0,
        remainingBalanceAfter: bal,
        status: 'pending',
        payments: [],
      });
      step++;
    }

    const newRemainingInterest = newUnpaid.reduce((s, i) => s + i.interest, 0);
    interestSaved = Math.max(
      0,
      roundMoney(oldRemainingInterest - newRemainingInterest)
    );
    clone.installments = [...paidList, ...newUnpaid];
    return { updatedLoan: clone, interestSaved };
  }

  // Otherwise cascade surplus sequentially across next installments
  for (
    let i = targetIdx + 1;
    i < clone.installments.length && surplus > 0.01;
    i++
  ) {
    const nextInst = clone.installments[i];
    if (nextInst.status === 'paid') continue;
    const needed = roundMoney(nextInst.totalAmount - nextInst.paidAmount);
    const applied = roundMoney(Math.min(needed, surplus));
    if (applied > 0) {
      nextInst.payments = [
        ...(nextInst.payments ?? []),
        makeEntry(applied, String(i)),
      ];
    }
    nextInst.paidAmount = roundMoney(nextInst.paidAmount + applied);
    nextInst.paidDate = paymentDate;
    nextInst.status =
      nextInst.paidAmount >= nextInst.totalAmount - 0.01 ? 'paid' : 'partial';
    surplus = roundMoney(surplus - applied);
  }

  // If the debtor/payer paid more than the entire remaining balance, record surplus as extra interest
  if (surplus > 0.01) {
    const lastInst = clone.installments[clone.installments.length - 1] ?? target;
    lastInst.interest = roundMoney(lastInst.interest + surplus);
    lastInst.totalAmount = roundMoney(lastInst.totalAmount + surplus);
    lastInst.paidAmount = roundMoney(lastInst.paidAmount + surplus);
    lastInst.paidDate = paymentDate;
    lastInst.status = 'paid';
    lastInst.payments = [
      ...(lastInst.payments ?? []),
      makeEntry(surplus, 'extra', 'Interés / excedente adicional'),
    ];
  }

  return { updatedLoan: clone, interestSaved: 0 };
}

export function postponeLoanSchedule(params: {
  loan: Loan;
  installmentId?: string;
  targetDueDate: string;
  mode: 'single' | 'all_unpaid';
  reason?: string;
}): {
  updatedLoan: Loan;
  oldDate: string;
  newDate: string;
  shiftedCount: number;
} {
  const { loan, installmentId, targetDueDate, mode, reason } = params;
  const clone: Loan = {
    ...loan,
    installments: loan.installments.map((inst) => ({
      ...inst,
      payments: Array.isArray(inst.payments) ? [...inst.payments] : [],
    })),
  };

  const targetIdx = installmentId
    ? clone.installments.findIndex((i) => i.id === installmentId && i.status !== 'paid')
    : clone.installments.findIndex((i) => i.status !== 'paid');

  if (targetIdx === -1 || !targetDueDate) {
    return {
      updatedLoan: clone,
      oldDate: loan.firstPaymentDate,
      newDate: targetDueDate || loan.firstPaymentDate,
      shiftedCount: 0,
    };
  }

  const oldDate = clone.installments[targetIdx].dueDate;
  const deltaDays = diffDays(oldDate, targetDueDate);
  let shiftedCount = 0;

  if (mode === 'all_unpaid') {
    for (let i = targetIdx; i < clone.installments.length; i++) {
      const inst = clone.installments[i];
      if (inst.status === 'paid') continue;
      inst.dueDate = i === targetIdx ? targetDueDate : shiftDateISO(inst.dueDate, deltaDays);
      shiftedCount++;
    }
  } else {
    clone.installments[targetIdx].dueDate = targetDueDate;
    shiftedCount = 1;
  }

  // Keep installments sorted cleanly by installmentNumber while updating firstPaymentDate if first changed
  if (clone.installments[0]) {
    clone.firstPaymentDate = clone.installments[0].dueDate;
  }

  const cleanReason = reason?.trim();
  const noteStamp = `[Pospuesto ${formatDateShort(oldDate)} -> ${formatDateShort(
    targetDueDate
  )}${cleanReason ? `: ${cleanReason}` : ''}]`;
  const combinedNote = clone.notes?.trim()
    ? `${clone.notes.trim()} · ${noteStamp}`
    : noteStamp;
  clone.notes = combinedNote.slice(0, 250);

  return {
    updatedLoan: clone,
    oldDate,
    newDate: targetDueDate,
    shiftedCount,
  };
}

export function computeLiquidBalance(state: FinanceState): number {
  const baseCurrency = state.currency;
  const rates = state.exchangeRates;
  if (Array.isArray(state.accounts) && state.accounts.length > 0) {
    return roundMoney(
      state.accounts.reduce(
        (sum, acc) => sum + getAccountBalanceInBase(acc, baseCurrency, rates),
        0
      )
    );
  }
  const netTransactions = state.transactions.reduce((sum, t) => {
    const amt = getTxAmountInBase(t, state.accounts, baseCurrency, rates);
    return sum + (t.type === 'income' ? amt : -amt);
  }, 0);
  return roundMoney((state.initialCashReserve ?? 0) + netTransactions);
}

export function buildAlerts(
  state: FinanceState,
  todayISO: string
): FinancialAlert[] {
  const alerts: FinancialAlert[] = [];
  const { alertSettings } = state;
  const baseCurrency = state.currency;
  const rates = state.exchangeRates;

  // 1. Loan installment alerts (overdue & upcoming)
  for (const loan of state.loans) {
    const loanCurr = getLoanCurrency(loan, baseCurrency);
    const unpaid = loan.installments.filter((i) => i.status !== 'paid');
    for (const inst of unpaid) {
      const daysUntil = diffDays(todayISO, inst.dueDate);
      const amountLeft = roundMoney(inst.totalAmount - inst.paidAmount);
      const isReceivable = loan.direction === 'granted';

      if (daysUntil < -loan.graceDays) {
        alerts.push({
          id: `overdue-${loan.id}-${inst.id}`,
          severity: 'critical',
          category: 'overdue',
          title: isReceivable
            ? `Cobro vencido: ${loan.title}`
            : `Préstamo vencido: ${loan.title}`,
          description: `${loan.counterparty} · Venció hace ${Math.abs(daysUntil)} días (${formatDateShort(inst.dueDate)}).`,
          amount: amountLeft,
          currency: loanCurr,
          dueDate: inst.dueDate,
          loanId: loan.id,
          installmentId: inst.id,
          actionLabel: isReceivable ? 'Registrar cobro' : 'Pagar ahora',
        });
      } else if (daysUntil <= alertSettings.daysBeforeDue) {
        const whenText =
          daysUntil === 0
            ? 'vence hoy'
            : daysUntil < 0
            ? `con ${Math.abs(daysUntil)}d de retraso`
            : `vence en ${daysUntil} día${daysUntil === 1 ? '' : 's'}`;
        alerts.push({
          id: `upcoming-${loan.id}-${inst.id}`,
          severity: daysUntil <= 2 ? 'warning' : 'info',
          category: 'upcoming',
          title: isReceivable
            ? `Cobro próximo: ${loan.title}`
            : `Pago próximo: ${loan.title}`,
          description: `${loan.counterparty} · ${whenText} (${formatDateShort(inst.dueDate)}).`,
          amount: amountLeft,
          currency: loanCurr,
          dueDate: inst.dueDate,
          loanId: loan.id,
          installmentId: inst.id,
          actionLabel: isReceivable ? 'Registrar cobro' : 'Registrar pago',
        });
      }
    }
  }

  // 2. Liquidity Risk Alert (Upcoming 14 days loan outflows vs liquid cash)
  const liquidCash = computeLiquidBalance(state);
  if (alertSettings.enableLiquidityRiskAlert) {
    let next14Outflows = 0;
    for (const loan of state.loans) {
      if (loan.direction !== 'received') continue;
      const loanCurr = getLoanCurrency(loan, baseCurrency);
      for (const inst of loan.installments) {
        if (inst.status === 'paid') continue;
        const d = diffDays(todayISO, inst.dueDate);
        if (d <= 14) {
          const left = Math.max(0, inst.totalAmount - inst.paidAmount);
          next14Outflows += convertCurrency(left, loanCurr, baseCurrency, rates);
        }
      }
    }
    if (next14Outflows > liquidCash) {
      alerts.push({
        id: `liquidity-crunch-${todayISO.slice(0, 7)}`,
        severity: 'critical',
        category: 'liquidity',
        title: 'Alerta de riesgo de liquidez (14 días)',
        description: `Tus préstamos vencidos o a pagar en 14 días superan tu liquidez disponible actual.`,
        amount: roundMoney(next14Outflows - liquidCash),
        currency: baseCurrency,
        actionLabel: 'Ver cuentas',
      });
    }
  }

  // 3. Upcoming & low-balance subscription alerts
  for (const sub of state.subscriptions ?? []) {
    if (sub.status !== 'active') continue;
    const daysUntil = diffDays(todayISO, sub.nextBillingDate);
    if (daysUntil <= alertSettings.daysBeforeDue) {
      const acc = state.accounts.find((a) => a.id === sub.accountId);
      const accCurrency = getAccountCurrency(acc, baseCurrency);
      const subInAccCurrency = convertCurrency(
        sub.amount,
        baseCurrency,
        accCurrency,
        rates
      );
      const insufficientFunds = acc ? acc.balance < subInAccCurrency : false;
      const whenText =
        daysUntil < 0
          ? `pendiente desde hace ${Math.abs(daysUntil)}d`
          : daysUntil === 0
          ? 'se debita hoy'
          : `vence en ${daysUntil} día${daysUntil === 1 ? '' : 's'}`;

      alerts.push({
        id: `sub-${sub.id}-${sub.nextBillingDate}`,
        severity: insufficientFunds || daysUntil <= 0 ? 'warning' : 'info',
        category: 'subscription',
        title: `Suscripción ${sub.name}`,
        description: `${sub.provider} (${whenText}) · Cuenta: ${
          acc?.name ?? 'Sin asignar'
        }${
          insufficientFunds
            ? ' · Saldo insuficiente para cubrir el débito.'
            : sub.autoDebit
            ? ' · Débito automático activo.'
            : ' · Débito manual.'
        }`,
        amount: sub.amount,
        currency: baseCurrency,
        dueDate: sub.nextBillingDate,
        subscriptionId: sub.id,
        actionLabel: 'Gestionar suscripción',
      });
    }
  }

  // Sort: critical first, then warning, then info
  const order = { critical: 0, warning: 1, info: 2 };
  return alerts
    .filter((a) => !state.dismissedAlertIds.includes(a.id))
    .sort((a, b) => order[a.severity] - order[b.severity]);
}

export function neutralizeCsvCell(cell: string | number | null | undefined): string {
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? String(cell) : '';
  }
  const s = String(cell ?? '');
  if (!s) return '';
  const isPureNumber = /^-?\d+(?:\.\d+)?$/.test(s.trim());
  if (!isPureNumber && /^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export function exportToCSV(filename: string, rows: (string | number)[][]) {
  const csvContent = rows
    .map((row) =>
      row
        .map((cell) => {
          const s = neutralizeCsvCell(cell);
          if (
            s.includes(',') ||
            s.includes('"') ||
            s.includes('\n') ||
            s.includes('\r')
          ) {
            return `"${s.replace(/"/g, '""')}"`;
          }
          return s;
        })
        .join(',')
    )
    .join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface NetWorthPoint {
  key: string;
  label: string;
  liquidCash: number;
  receivable: number;
  payable: number;
  netWorth: number;
}

export function buildNetWorthHistory(
  state: FinanceState,
  todayISO: string,
  fromDate: string,
  toDate: string
): NetWorthPoint[] {
  const effectiveEnd = toDate > todayISO ? todayISO : toDate;
  const effectiveStart = fromDate > effectiveEnd ? effectiveEnd : fromDate;

  const spanDays = Math.max(1, diffDays(effectiveStart, effectiveEnd) + 1);
  const checkpoints: { key: string; endDate: string; label: string }[] = [];

  if (spanDays <= 14) {
    for (let i = 0; i < spanDays; i++) {
      const d = shiftDateISO(effectiveStart, i);
      const [, m, day] = d.split('-');
      checkpoints.push({ key: d, endDate: d, label: `${day}/${m}` });
    }
  } else if (spanDays <= 70) {
    let cursor = effectiveStart;
    let idx = 1;
    while (cursor <= effectiveEnd) {
      const candidateEnd = shiftDateISO(cursor, 6);
      const endDate = candidateEnd <= effectiveEnd ? candidateEnd : effectiveEnd;
      const [, m, day] = endDate.split('-');
      checkpoints.push({
        key: `${endDate}-${idx}`,
        endDate,
        label: `${day}/${m}`,
      });
      cursor = shiftDateISO(endDate, 1);
      idx++;
    }
  } else {
    const [sy, sm] = effectiveStart.split('-').map(Number);
    const [ey, em] = effectiveEnd.split('-').map(Number);
    const totalMonths = Math.min(12, Math.max(1, (ey - sy) * 12 + (em - sm) + 1));
    for (let i = 0; i < totalMonths; i++) {
      const dt = new Date(sy, sm - 1 + i, 1);
      const lastDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
      const endISO = toISODate(lastDay);
      const clampedEnd = endISO > effectiveEnd ? effectiveEnd : endISO;
      const lbl = dt.toLocaleDateString('es-ES', { month: 'short' });
      checkpoints.push({
        key: `${dt.getFullYear()}-${dt.getMonth() + 1}`,
        endDate: clampedEnd,
        label: lbl.charAt(0).toUpperCase() + lbl.slice(1),
      });
    }
  }

  const baseCurrency = state.currency;
  const rates = state.exchangeRates;
  const currentLiquid = computeLiquidBalance(state);
  const currentReceivable = state.loans
    .filter((l) => l.direction === 'granted')
    .reduce((s, l) => {
      const raw = l.installments.reduce(
        (si, i) => si + Math.max(0, i.totalAmount - i.paidAmount),
        0
      );
      return s + convertCurrency(raw, getLoanCurrency(l, baseCurrency), baseCurrency, rates);
    }, 0);
  const currentPayable = state.loans
    .filter((l) => l.direction === 'received')
    .reduce((s, l) => {
      const raw = l.installments.reduce(
        (si, i) => si + Math.max(0, i.totalAmount - i.paidAmount),
        0
      );
      return s + convertCurrency(raw, getLoanCurrency(l, baseCurrency), baseCurrency, rates);
    }, 0);

  // Reconstruct balance at each checkpoint endDate by reversing transactions & loan events occurring strictly after endDate
  return checkpoints.map((cp) => {
    let liquid = currentLiquid;
    for (const tx of state.transactions) {
      if (tx.date > cp.endDate && tx.date <= todayISO) {
        const amtBase = getTxAmountInBase(tx, state.accounts, baseCurrency, rates);
        liquid += tx.type === 'income' ? -amtBase : amtBase;
      }
    }

    let receivable = currentReceivable;
    let payable = currentPayable;

    for (const loan of state.loans) {
      const loanCurr = getLoanCurrency(loan, baseCurrency);
      const totalAgreed = convertCurrency(
        loan.installments.reduce((s, i) => s + i.totalAmount, 0),
        loanCurr,
        baseCurrency,
        rates
      );
      let paidAfter = 0;
      for (const inst of loan.installments) {
        if (Array.isArray(inst.payments) && inst.payments.length > 0) {
          for (const p of inst.payments) {
            if (p.date > cp.endDate && p.date <= todayISO) {
              paidAfter += convertCurrency(p.amount, loanCurr, baseCurrency, rates);
            }
          }
        } else if (
          inst.paidAmount > 0 &&
          inst.paidDate &&
          inst.paidDate > cp.endDate &&
          inst.paidDate <= todayISO
        ) {
          paidAfter += convertCurrency(inst.paidAmount, loanCurr, baseCurrency, rates);
        }
      }

      if (loan.startDate > cp.endDate) {
        const currentRemaining = convertCurrency(
          loan.installments.reduce(
            (s, i) => s + Math.max(0, i.totalAmount - i.paidAmount),
            0
          ),
          loanCurr,
          baseCurrency,
          rates
        );
        if (loan.direction === 'granted') receivable -= currentRemaining;
        else payable -= currentRemaining;
      } else if (paidAfter > 0) {
        const cap = Math.min(paidAfter, totalAgreed);
        if (loan.direction === 'granted') receivable += cap;
        else payable += cap;
      }
    }

    liquid = roundMoney(liquid);
    receivable = Math.max(0, roundMoney(receivable));
    payable = Math.max(0, roundMoney(payable));

    return {
      key: cp.key,
      label: cp.label,
      liquidCash: liquid,
      receivable,
      payable,
      netWorth: roundMoney(liquid + receivable - payable),
    };
  });
}

export function shiftDateISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return toISODate(dt);
}

export interface TopDebtorSummary {
  loanId: string;
  name: string;
  currency?: CurrencyCode;
  principal: number;
  interest: number;
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  paidPct: number;
  isOverdue: boolean;
  isSettled: boolean;
}

export function buildTopDebtorsSummary(
  loans: Loan[],
  todayISO: string,
  baseCurrency: CurrencyCode = 'USD',
  rates?: ExchangeRates
): TopDebtorSummary[] {
  return loans
    .filter((l) => l.direction === 'granted')
    .map((loan) => {
      const loanCurr = getLoanCurrency(loan, baseCurrency);
      const metrics = getLoanMetrics(loan, todayISO);
      const rawInterest = roundMoney(
        loan.installments.reduce((s, i) => s + i.interest, 0)
      );
      const rawTotal = roundMoney(loan.principalAmount + rawInterest);
      const rawPaid = roundMoney(
        loan.installments.reduce((s, i) => s + i.paidAmount, 0)
      );
      const rawPending = Math.max(0, roundMoney(rawTotal - rawPaid));

      const principal = convertCurrency(loan.principalAmount, loanCurr, baseCurrency, rates);
      const interest = convertCurrency(rawInterest, loanCurr, baseCurrency, rates);
      const totalAmount = convertCurrency(rawTotal, loanCurr, baseCurrency, rates);
      const paidAmount = convertCurrency(rawPaid, loanCurr, baseCurrency, rates);
      const pendingAmount = convertCurrency(rawPending, loanCurr, baseCurrency, rates);

      const paidPct =
        totalAmount > 0
          ? Math.min(100, Math.max(0, (paidAmount / totalAmount) * 100))
          : 100;

      return {
        loanId: loan.id,
        name: loan.title,
        currency: loanCurr,
        principal,
        interest,
        totalAmount,
        paidAmount,
        pendingAmount,
        paidPct,
        isOverdue: !metrics.isSettled && metrics.overdueInstallments.length > 0,
        isSettled: metrics.isSettled,
      };
    })
    .sort((a, b) => b.totalAmount - a.totalAmount);
}

export interface InterestVsPrincipalSummary {
  grantedPrincipalRecovered: number;
  grantedInterestEarned: number;
  grantedTotalPending: number;
  receivedPrincipalPaid: number;
  receivedInterestPaid: number;
  receivedTotalPending: number;
}

export function buildInterestVsPrincipalSummary(
  loans: Loan[],
  baseCurrency: CurrencyCode = 'USD',
  rates?: ExchangeRates
): InterestVsPrincipalSummary {
  let grantedPrincipalRecovered = 0;
  let grantedInterestEarned = 0;
  let grantedTotalPending = 0;
  let receivedPrincipalPaid = 0;
  let receivedInterestPaid = 0;
  let receivedTotalPending = 0;

  for (const loan of loans) {
    const loanCurr = getLoanCurrency(loan, baseCurrency);
    let loanPrincipalPaid = 0;
    let loanInterestPaid = 0;
    let loanPending = 0;

    for (const inst of loan.installments) {
      const paid = Math.max(0, inst.paidAmount);
      const total = Math.max(0, inst.totalAmount);
      loanPending += Math.max(0, total - paid);

      if (paid > 0) {
        if (paid >= total - 0.01) {
          loanPrincipalPaid += inst.principal;
          loanInterestPaid += inst.interest + Math.max(0, paid - total);
        } else if (total > 0) {
          const ratio = paid / total;
          loanPrincipalPaid += inst.principal * ratio;
          loanInterestPaid += inst.interest * ratio;
        }
      }
    }

    const pConv = convertCurrency(
      loanPrincipalPaid + (loan.extraPrepaymentsTotal ?? 0),
      loanCurr,
      baseCurrency,
      rates
    );
    const iConv = convertCurrency(loanInterestPaid, loanCurr, baseCurrency, rates);
    const pendConv = convertCurrency(loanPending, loanCurr, baseCurrency, rates);

    if (loan.direction === 'granted') {
      grantedPrincipalRecovered += pConv;
      grantedInterestEarned += iConv;
      grantedTotalPending += pendConv;
    } else {
      receivedPrincipalPaid += pConv;
      receivedInterestPaid += iConv;
      receivedTotalPending += pendConv;
    }
  }

  return {
    grantedPrincipalRecovered: roundMoney(grantedPrincipalRecovered),
    grantedInterestEarned: roundMoney(grantedInterestEarned),
    grantedTotalPending: roundMoney(grantedTotalPending),
    receivedPrincipalPaid: roundMoney(receivedPrincipalPaid),
    receivedInterestPaid: roundMoney(receivedInterestPaid),
    receivedTotalPending: roundMoney(receivedTotalPending),
  };
}

export interface WeekdaySpendDatum {
  dayIndex: number; // 0=Lun .. 6=Dom
  label: string;
  amount: number;
  count: number;
}

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function buildWeekdaySpendSummary(
  transactions: Transaction[],
  baseCurrency: CurrencyCode = 'USD',
  accounts: FinancialAccount[] = [],
  rates?: ExchangeRates
): WeekdaySpendDatum[] {
  const buckets: WeekdaySpendDatum[] = WEEKDAY_LABELS.map((label, idx) => ({
    dayIndex: idx,
    label,
    amount: 0,
    count: 0,
  }));

  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.isTransfer || !tx.date) continue;
    const [y, m, d] = tx.date.split('-').map(Number);
    if (!y || !m || !d) continue;
    const jsDay = new Date(y, m - 1, d).getDay(); // 0=Sun..6=Sat
    const mondayFirstIdx = (jsDay + 6) % 7;
    const amt = getTxAmountInBase(tx, accounts, baseCurrency, rates);
    buckets[mondayFirstIdx].amount = roundMoney(
      buckets[mondayFirstIdx].amount + amt
    );
    buckets[mondayFirstIdx].count += 1;
  }

  return buckets;
}

export function getTopExpenses(
  transactions: Transaction[],
  limit = 5,
  baseCurrency: CurrencyCode = 'USD',
  accounts: FinancialAccount[] = [],
  rates?: ExchangeRates
): Transaction[] {
  return transactions
    .filter((tx) => tx.type === 'expense' && !tx.isTransfer)
    .sort(
      (a, b) =>
        getTxAmountInBase(b, accounts, baseCurrency, rates) -
        getTxAmountInBase(a, accounts, baseCurrency, rates)
    )
    .slice(0, limit);
}

export interface DailyClosingSummary {
  dateISO: string;
  incomeToday: number;
  expenseToday: number;
  loanCollectionsToday: number;
  loanPaymentsToday: number;
  netToday: number;
  closingCash: number;
  receivableTotal: number;
  payableTotal: number;
  closingNetWorth: number;
  movementsCountToday: number;
}

export function buildDailyClosingSummary(
  state: FinanceState,
  todayISO: string
): DailyClosingSummary {
  const baseCurrency = state.currency;
  const rates = state.exchangeRates;
  let incomeToday = 0;
  let expenseToday = 0;
  let movementsCountToday = 0;

  for (const tx of state.transactions) {
    if (tx.date !== todayISO || tx.isTransfer) continue;
    movementsCountToday++;
    const amt = getTxAmountInBase(tx, state.accounts, baseCurrency, rates);
    if (tx.type === 'income') incomeToday += amt;
    else expenseToday += amt;
  }

  let loanCollectionsToday = 0;
  let loanPaymentsToday = 0;
  let receivableTotal = 0;
  let payableTotal = 0;

  for (const loan of state.loans) {
    const loanCurr = getLoanCurrency(loan, baseCurrency);
    for (const inst of loan.installments) {
      const left = convertCurrency(
        Math.max(0, inst.totalAmount - inst.paidAmount),
        loanCurr,
        baseCurrency,
        rates
      );
      if (loan.direction === 'granted') receivableTotal += left;
      else payableTotal += left;

      if (Array.isArray(inst.payments) && inst.payments.length > 0) {
        for (const p of inst.payments) {
          if (p.date === todayISO) {
            const pConv = convertCurrency(p.amount, loanCurr, baseCurrency, rates);
            if (loan.direction === 'granted') loanCollectionsToday += pConv;
            else loanPaymentsToday += pConv;
          }
        }
      } else if (inst.paidDate === todayISO && inst.paidAmount > 0) {
        const pConv = convertCurrency(inst.paidAmount, loanCurr, baseCurrency, rates);
        if (loan.direction === 'granted') loanCollectionsToday += pConv;
        else loanPaymentsToday += pConv;
      }
    }
  }

  const closingCash = computeLiquidBalance(state);
  receivableTotal = roundMoney(receivableTotal);
  payableTotal = roundMoney(payableTotal);

  return {
    dateISO: todayISO,
    incomeToday: roundMoney(incomeToday),
    expenseToday: roundMoney(expenseToday),
    loanCollectionsToday: roundMoney(loanCollectionsToday),
    loanPaymentsToday: roundMoney(loanPaymentsToday),
    netToday: roundMoney(incomeToday - expenseToday),
    closingCash,
    receivableTotal,
    payableTotal,
    closingNetWorth: roundMoney(closingCash + receivableTotal - payableTotal),
    movementsCountToday,
  };
}

export function formatLoanWhatsAppMessage(params: {
  loan: Loan;
  remainingAmount: number;
  dueDate: string;
  currency: CurrencyCode;
  isOverdue: boolean;
}): string {
  const { loan, remainingAmount, dueDate, currency, isOverdue } = params;
  const formattedAmt = formatCurrency(remainingAmount, currency);
  const formattedDue = formatDateShort(dueDate);
  if (isOverdue) {
    return `Hola ${loan.counterparty}, te recuerdo amablemente el saldo pendiente de ${formattedAmt} (${loan.title}), que venció el ${formattedDue}. ¿Me confirmas cuando realices el abono o transferencia? ¡Gracias!`;
  }
  return `Hola ${loan.counterparty}, te recuerdo el próximo cobro de ${formattedAmt} (${loan.title}) con fecha ${formattedDue}. ¡Muchas gracias!`;
}

export function buildWhatsAppReminderUrl(params: {
  loan: Loan;
  remainingAmount: number;
  dueDate: string;
  currency: CurrencyCode;
  isOverdue: boolean;
}): string {
  const msg = formatLoanWhatsAppMessage(params);
  const digits = (params.loan.phone ?? '').replace(/[^\d]/g, '');
  const base = digits.length >= 6 ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(msg)}`;
}

export interface PaydayWindowSummary {
  cutoffDateISO: string;
  cutoffLabel: string;
  daysLeft: number;
  liquidCash: number;
  loanCommitments: number;
  subscriptionCommitments: number;
  recurringCommitments: number;
  totalCommitments: number;
  expectedCollections: number;
  freeUntilPayday: number;
  dailyAllowance: number;
}

export function computePaydayWindowSummary(
  state: FinanceState,
  todayISO: string,
  mode: 'quincena' | 'month' = 'quincena'
): PaydayWindowSummary {
  const [yStr, mStr, dStr] = todayISO.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || 1;
  const d = Number(dStr) || 1;
  const lastDay = new Date(y, m, 0).getDate();
  const pad2 = (n: number) => String(n).padStart(2, '0');

  let cutoffDay = lastDay;
  let cutoffLabel = `Fin de mes (${lastDay})`;
  if (mode === 'quincena' && d <= 15) {
    cutoffDay = 15;
    cutoffLabel = 'Quincena del 15';
  } else if (mode === 'quincena') {
    cutoffLabel = `Quincena del ${lastDay}`;
  }

  const cutoffDateISO = `${y}-${pad2(m)}-${pad2(cutoffDay)}`;
  const daysLeft = Math.max(1, diffDays(todayISO, cutoffDateISO) + 1);

  const baseCurrency = state.currency;
  const rates = state.exchangeRates;
  const liquidCash = computeLiquidBalance(state);

  let loanCommitments = 0;
  let expectedCollections = 0;

  for (const loan of state.loans) {
    const loanCurr = getLoanCurrency(loan, baseCurrency);
    for (const inst of loan.installments) {
      if (inst.status === 'paid') continue;
      if (inst.dueDate <= cutoffDateISO) {
        const left = convertCurrency(
          Math.max(0, inst.totalAmount - inst.paidAmount),
          loanCurr,
          baseCurrency,
          rates
        );
        if (loan.direction === 'received') loanCommitments += left;
        else expectedCollections += left;
      }
    }
  }

  let subscriptionCommitments = 0;
  for (const sub of state.subscriptions ?? []) {
    if (sub.status !== 'active') continue;
    if (sub.nextBillingDate && sub.nextBillingDate <= cutoffDateISO) {
      const subAcc = state.accounts.find((a) => a.id === sub.accountId);
      const subCurr = getAccountCurrency(subAcc, baseCurrency);
      subscriptionCommitments += convertCurrency(
        sub.amount,
        subCurr,
        baseCurrency,
        rates
      );
    }
  }

  let recurringCommitments = 0;
  for (const rule of state.recurringRules ?? []) {
    if (rule.status !== 'active') continue;
    if (rule.nextRunDate && rule.nextRunDate <= cutoffDateISO) {
      const ruleAcc = state.accounts.find((a) => a.id === rule.accountId);
      const ruleCurr = rule.currency ?? getAccountCurrency(ruleAcc, baseCurrency);
      const amtBase = convertCurrency(rule.amount, ruleCurr, baseCurrency, rates);
      if (rule.type === 'expense') recurringCommitments += amtBase;
      else expectedCollections += amtBase;
    }
  }

  const totalCommitments = roundMoney(
    loanCommitments + subscriptionCommitments + recurringCommitments
  );
  const freeUntilPayday = roundMoney(liquidCash - totalCommitments);
  const dailyAllowance = roundMoney(Math.max(0, freeUntilPayday) / daysLeft);

  return {
    cutoffDateISO,
    cutoffLabel,
    daysLeft,
    liquidCash,
    loanCommitments: roundMoney(loanCommitments),
    subscriptionCommitments: roundMoney(subscriptionCommitments),
    recurringCommitments: roundMoney(recurringCommitments),
    totalCommitments,
    expectedCollections: roundMoney(expectedCollections),
    freeUntilPayday,
    dailyAllowance,
  };
}

