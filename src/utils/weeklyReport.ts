import {
  CurrencyCode,
  FinancialAccount,
  FinanceState,
  Loan,
  LoanInstallment,
  Subscription,
  Transaction,
} from '../types/finance';
import { formatDayMonth, shiftISODays } from './dateRange';
import {
  computeLiquidBalance,
  convertCurrency,
  formatCurrency,
  formatDateShort,
  getAccountBalanceInBase,
  getAccountCurrency,
  getLoanCurrency,
  getTodayISO,
  getTransactionCurrency,
  getTxAmountInBase,
  roundMoney,
  toISODate,
} from './financeMath';

export type WeeklyReportPeriodMode = 'closed-week' | 'current-week';

export interface WeeklyCategoryStat {
  category: string;
  amount: number;
  pct: number;
}

export interface WeeklyReportData {
  mondayKey: string;
  periodMode: WeeklyReportPeriodMode;
  fromDate: string;
  toDate: string;
  periodLabel: string;
  accounts: FinancialAccount[];
  liquidCash: number;
  receivableTotal: number;
  payableTotal: number;
  totalWithReceivables: number;
  netWorth: number;
  incomeTotal: number;
  expenseTotal: number;
  netFlow: number;
  txCount: number;
  prevIncomeTotal: number;
  prevExpenseTotal: number;
  incomeDeltaPct: number | null;
  expenseDeltaPct: number | null;
  topExpenseCategories: WeeklyCategoryStat[];
  topIncomeCategories: WeeklyCategoryStat[];
  transactions: Transaction[];
  upcomingLoans: {
    loan: Loan;
    installment: LoanInstallment;
    amountLeft: number;
  }[];
  upcomingSubscriptions: Subscription[];
  upcomingOutflowTotal: number;
  upcomingInflowTotal: number;
}

export function getMondayOfWeekISO(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const dayOfWeek = dt.getDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  dt.setDate(dt.getDate() + diffToMonday);
  return toISODate(dt);
}

export function isMondayISO(dateISO: string): boolean {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.getDay() === 1;
}

export function buildWeeklyReportData(
  state: FinanceState,
  referenceDateISO: string = getTodayISO(),
  periodMode: WeeklyReportPeriodMode = 'closed-week'
): WeeklyReportData {
  const currentMondayISO = getMondayOfWeekISO(referenceDateISO);
  const baseCurrency = state.currency;
  const rates = state.exchangeRates;

  const fromDate =
    periodMode === 'closed-week'
      ? shiftISODays(currentMondayISO, -7)
      : currentMondayISO;
  const toDate =
    periodMode === 'closed-week'
      ? shiftISODays(currentMondayISO, -1)
      : referenceDateISO;

  const prevFromDate = shiftISODays(fromDate, -7);
  const prevToDate = shiftISODays(fromDate, -1);

  const periodLabel = `${formatDayMonth(fromDate)} – ${formatDayMonth(toDate)}`;

  const activeAccounts = state.accounts
    .filter((a) => a.active !== false)
    .slice()
    .sort(
      (a, b) =>
        getAccountBalanceInBase(b, baseCurrency, rates) -
        getAccountBalanceInBase(a, baseCurrency, rates)
    );

  const liquidCash = computeLiquidBalance(state);

  let receivableTotal = 0;
  let payableTotal = 0;
  for (const loan of state.loans) {
    const loanCurr = getLoanCurrency(loan, baseCurrency);
    const pendingRaw = loan.installments.reduce(
      (sum, inst) => sum + Math.max(0, inst.totalAmount - inst.paidAmount),
      0
    );
    const pending = convertCurrency(pendingRaw, loanCurr, baseCurrency, rates);
    if (loan.direction === 'granted') receivableTotal += pending;
    else payableTotal += pending;
  }
  receivableTotal = roundMoney(receivableTotal);
  payableTotal = roundMoney(payableTotal);

  const totalWithReceivables = roundMoney(liquidCash + receivableTotal);
  const netWorth = roundMoney(liquidCash + receivableTotal - payableTotal);

  const weekTransactions = state.transactions
    .filter((tx) => tx.date >= fromDate && tx.date <= toDate && !tx.isTransfer)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));

  let incomeTotal = 0;
  let expenseTotal = 0;
  const expByCat = new Map<string, number>();
  const incByCat = new Map<string, number>();

  for (const tx of weekTransactions) {
    const amt = getTxAmountInBase(tx, state.accounts, baseCurrency, rates);
    if (tx.type === 'income') {
      incomeTotal += amt;
      incByCat.set(tx.category, (incByCat.get(tx.category) ?? 0) + amt);
    } else {
      expenseTotal += amt;
      expByCat.set(tx.category, (expByCat.get(tx.category) ?? 0) + amt);
    }
  }

  incomeTotal = roundMoney(incomeTotal);
  expenseTotal = roundMoney(expenseTotal);
  const netFlow = roundMoney(incomeTotal - expenseTotal);

  let prevIncomeTotal = 0;
  let prevExpenseTotal = 0;
  for (const tx of state.transactions) {
    if (tx.isTransfer) continue;
    if (tx.date >= prevFromDate && tx.date <= prevToDate) {
      const amt = getTxAmountInBase(tx, state.accounts, baseCurrency, rates);
      if (tx.type === 'income') prevIncomeTotal += amt;
      else prevExpenseTotal += amt;
    }
  }
  prevIncomeTotal = roundMoney(prevIncomeTotal);
  prevExpenseTotal = roundMoney(prevExpenseTotal);

  const incomeDeltaPct =
    prevIncomeTotal > 0
      ? ((incomeTotal - prevIncomeTotal) / prevIncomeTotal) * 100
      : null;
  const expenseDeltaPct =
    prevExpenseTotal > 0
      ? ((expenseTotal - prevExpenseTotal) / prevExpenseTotal) * 100
      : null;

  const topExpenseCategories: WeeklyCategoryStat[] = Array.from(expByCat.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([category, amount]) => ({
      category,
      amount: roundMoney(amount),
      pct: expenseTotal > 0 ? Math.round((amount / expenseTotal) * 100) : 0,
    }));

  const topIncomeCategories: WeeklyCategoryStat[] = Array.from(incByCat.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([category, amount]) => ({
      category,
      amount: roundMoney(amount),
      pct: incomeTotal > 0 ? Math.round((amount / incomeTotal) * 100) : 0,
    }));

  const nextWeekEnd = shiftISODays(referenceDateISO, 7);
  const upcomingLoans: {
    loan: Loan;
    installment: LoanInstallment;
    amountLeft: number;
  }[] = [];

  for (const loan of state.loans) {
    const loanCurr = getLoanCurrency(loan, baseCurrency);
    for (const inst of loan.installments) {
      if (inst.status === 'paid') continue;
      if (inst.dueDate <= nextWeekEnd) {
        const rawLeft = Math.max(0, inst.totalAmount - inst.paidAmount);
        upcomingLoans.push({
          loan,
          installment: inst,
          amountLeft: convertCurrency(rawLeft, loanCurr, baseCurrency, rates),
        });
        break;
      }
    }
  }
  upcomingLoans.sort((a, b) =>
    a.installment.dueDate.localeCompare(b.installment.dueDate)
  );

  const upcomingSubscriptions = state.subscriptions
    .filter(
      (s) =>
        s.status === 'active' &&
        s.nextBillingDate >= referenceDateISO &&
        s.nextBillingDate <= nextWeekEnd
    )
    .slice()
    .sort((a, b) => a.nextBillingDate.localeCompare(b.nextBillingDate));

  const upcomingOutflowTotal = roundMoney(
    upcomingLoans
      .filter((x) => x.loan.direction === 'received')
      .reduce((s, x) => s + x.amountLeft, 0) +
      upcomingSubscriptions.reduce((s, x) => s + x.amount, 0)
  );
  const upcomingInflowTotal = roundMoney(
    upcomingLoans
      .filter((x) => x.loan.direction === 'granted')
      .reduce((s, x) => s + x.amountLeft, 0)
  );

  return {
    mondayKey: currentMondayISO,
    periodMode,
    fromDate,
    toDate,
    periodLabel,
    accounts: activeAccounts,
    liquidCash,
    receivableTotal,
    payableTotal,
    totalWithReceivables,
    netWorth,
    incomeTotal,
    expenseTotal,
    netFlow,
    txCount: weekTransactions.length,
    prevIncomeTotal,
    prevExpenseTotal,
    incomeDeltaPct,
    expenseDeltaPct,
    topExpenseCategories,
    topIncomeCategories,
    transactions: weekTransactions,
    upcomingLoans,
    upcomingSubscriptions,
    upcomingOutflowTotal,
    upcomingInflowTotal,
  };
}

export function formatWeeklyReportText(
  report: WeeklyReportData,
  currency: CurrencyCode
): string {
  const lines: string[] = [
    `REPORTE SEMANAL KAUDAL (${report.periodLabel})`,
    `========================================`,
    ``,
    `RESUMEN DE CUENTAS Y PATRIMONIO`,
    `• Saldo total en cuentas: ${formatCurrency(report.liquidCash, currency)}`,
    `• Por cobrar: +${formatCurrency(report.receivableTotal, currency)}`,
    `• Por pagar: -${formatCurrency(report.payableTotal, currency)}`,
    `• Total con cobros: ${formatCurrency(report.totalWithReceivables, currency)}`,
    `• Patrimonio neto: ${formatCurrency(report.netWorth, currency)}`,
    ``,
    `Detalle por cuenta:`,
    ...(report.accounts.length > 0
      ? report.accounts.map(
          (a) => `  - ${a.name}: ${formatCurrency(a.balance, currency)}`
        )
      : [`  - Sin cuentas registradas`]),
    ``,
    `RESUMEN DE MOVIMIENTOS (${report.txCount} registros)`,
    `• Ingresos de la semana: +${formatCurrency(report.incomeTotal, currency)}`,
    `• Gastos de la semana: -${formatCurrency(report.expenseTotal, currency)}`,
    `• Flujo neto semanal: ${report.netFlow >= 0 ? '+' : ''}${formatCurrency(
      report.netFlow,
      currency
    )}`,
  ];

  if (report.topExpenseCategories.length > 0) {
    lines.push(``, `Principales categorías de gasto:`);
    for (const c of report.topExpenseCategories) {
      lines.push(
        `  - ${c.category}: ${formatCurrency(c.amount, currency)} (${c.pct}%)`
      );
    }
  }

  if (report.transactions.length > 0) {
    lines.push(``, `Movimientos recientes de la semana:`);
    for (const tx of report.transactions.slice(0, 15)) {
      const sign = tx.type === 'income' ? '+' : '-';
      lines.push(
        `  - ${tx.date} | ${tx.description} (${tx.category}): ${sign}${formatCurrency(
          tx.amount,
          currency
        )}`
      );
    }
    if (report.transactions.length > 15) {
      lines.push(`  ... y ${report.transactions.length - 15} movimientos más.`);
    }
  }

  if (report.upcomingLoans.length > 0 || report.upcomingSubscriptions.length > 0) {
    lines.push(``, `COMPROMISOS PRÓXIMOS 7 DÍAS`);
    for (const item of report.upcomingLoans) {
      lines.push(
        `  - ${item.installment.dueDate} | ${
          item.loan.direction === 'granted' ? 'Cobro' : 'Pago'
        }: ${item.loan.title} (${formatCurrency(item.amountLeft, currency)})`
      );
    }
    for (const sub of report.upcomingSubscriptions) {
      lines.push(
        `  - ${sub.nextBillingDate} | Suscripción ${sub.name} (${formatCurrency(
          sub.amount,
          currency
        )})`
      );
    }
  }

  return lines.join('\n');
}

export function exportWeeklyReportCSV(
  report: WeeklyReportData,
  currency: CurrencyCode
): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows: (string | number)[][] = [
    ['REPORTE SEMANAL KAUDAL', report.periodLabel, currency],
    [],
    ['CUENTAS', 'Tipo', 'Saldo Actual'],
    ...report.accounts.map((a) => [a.name, a.type, a.balance.toFixed(2)]),
    ['TOTAL EN CUENTAS', '', report.liquidCash.toFixed(2)],
    ['POR COBRAR', '', report.receivableTotal.toFixed(2)],
    ['POR PAGAR', '', report.payableTotal.toFixed(2)],
    ['PATRIMONIO NETO', '', report.netWorth.toFixed(2)],
    [],
    ['MOVIMIENTOS DE LA SEMANA', 'Descripción', 'Categoría', 'Tipo', 'Monto'],
    ...report.transactions.map((tx) => [
      tx.date,
      tx.description,
      tx.category,
      tx.type === 'income' ? 'Ingreso' : 'Gasto',
      (tx.type === 'income' ? tx.amount : -tx.amount).toFixed(2),
    ]),
  ];

  const csv = rows.map((r) => r.map(escapeCell).join(',')).join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `kaudal-reporte-semanal-${report.fromDate}-a-${report.toDate}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function sendWeeklyBrowserNotification(
  report: WeeklyReportData,
  currency: CurrencyCode
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const title = `Kaudal · Reporte semanal (${report.periodLabel})`;
  const body = `Cuentas: ${formatCurrency(
    report.liquidCash,
    currency
  )} · Patrimonio: ${formatCurrency(
    report.netWorth,
    currency
  )} · Ingresos: +${formatCurrency(
    report.incomeTotal,
    currency
  )} · Gastos: -${formatCurrency(report.expenseTotal, currency)}`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1000)),
      ]);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: `kaudal-weekly-${report.mondayKey}`,
        });
        return true;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: `kaudal-weekly-${report.mondayKey}`,
    });
    return true;
  } catch {
    return false;
  }
}

function pdfSafe(value: string): string {
  return String(value ?? '')
    .replace(/[–—]/g, '-')
    .replace(/[•·]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

export async function buildWeeklyReportPDF(
  report: WeeklyReportData,
  currency: CurrencyCode,
  accountsForLookup: FinancialAccount[] = report.accounts
): Promise<{ blob: Blob; filename: string }> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      y = 16;
    }
  };

  // Top Header Banner
  doc.setFillColor(11, 16, 33);
  doc.roundedRect(margin, y, contentW, 28, 3, 3, 'F');
  doc.setTextColor(165, 180, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('KAUDAL - REPORTE SEMANAL', margin + 5, y + 7);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text('Resumen de Cuentas y Movimientos', margin + 5, y + 14.5);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    pdfSafe(
      `Periodo: ${report.periodLabel}  |  ${report.txCount} movimientos  |  Moneda base: ${currency}`
    ),
    margin + 5,
    y + 21.5
  );
  y += 34;

  // KPI Summary Grid (2x2)
  const kpis = [
    {
      label: 'Saldo en cuentas',
      value: formatCurrency(report.liquidCash, currency),
    },
    {
      label: 'Patrimonio neto',
      value: formatCurrency(report.netWorth, currency),
    },
    {
      label: 'Ingresos de la semana',
      value: `+${formatCurrency(report.incomeTotal, currency)}`,
    },
    {
      label: 'Gastos de la semana',
      value: `-${formatCurrency(report.expenseTotal, currency)}`,
    },
  ];
  const cardW = (contentW - 4) / 2;
  for (let i = 0; i < kpis.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = margin + col * (cardW + 4);
    const cy = y + row * 17;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, cy, cardW, 14.5, 2, 2, 'FD');
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(pdfSafe(kpis[i].label), cx + 3.5, cy + 5.2);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(pdfSafe(kpis[i].value), cx + 3.5, cy + 11.2);
  }
  y += 37;

  // Net Flow + Loans Strip
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    pdfSafe(
      `Flujo neto semanal: ${report.netFlow >= 0 ? '+' : ''}${formatCurrency(
        report.netFlow,
        currency
      )}   |   Por cobrar: +${formatCurrency(
        report.receivableTotal,
        currency
      )}   |   Por pagar: -${formatCurrency(report.payableTotal, currency)}`
    ),
    margin,
    y
  );
  y += 8;

  // Accounts Section
  ensureSpace(16);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Saldos por cuenta', margin, y);
  y += 5;

  if (report.accounts.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Sin cuentas activas registradas.', margin, y);
    y += 6;
  } else {
    for (const acc of report.accounts) {
      ensureSpace(7);
      const accCurr = getAccountCurrency(acc, currency);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text(pdfSafe(`${acc.name} (${accCurr})`), margin + 2, y);
      doc.setFont('helvetica', 'bold');
      doc.text(pdfSafe(formatCurrency(acc.balance, accCurr)), pageW - margin, y, {
        align: 'right',
      });
      y += 5.5;
    }
  }
  y += 3;

  // Top Expense Categories
  if (report.topExpenseCategories.length > 0) {
    ensureSpace(16);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Principales categorias de gasto', margin, y);
    y += 5.5;

    for (const cat of report.topExpenseCategories) {
      ensureSpace(7);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(51, 65, 85);
      doc.text(pdfSafe(`${cat.category} (${cat.pct}%)`), margin + 2, y);
      doc.setFont('helvetica', 'bold');
      doc.text(
        pdfSafe(formatCurrency(cat.amount, currency)),
        pageW - margin,
        y,
        { align: 'right' }
      );
      y += 5.2;
    }
    y += 3;
  }

  // Transactions Section
  ensureSpace(16);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(
    pdfSafe(`Movimientos de la semana (${report.transactions.length})`),
    margin,
    y
  );
  y += 5.5;

  if (report.transactions.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Sin ingresos ni gastos registrados en este periodo.', margin, y);
    y += 6;
  } else {
    for (const tx of report.transactions.slice(0, 40)) {
      ensureSpace(8);
      const txCurr = getTransactionCurrency(tx, accountsForLookup, currency);
      const sign = tx.type === 'income' ? '+' : '-';
      const label = pdfSafe(
        `${formatDateShort(tx.date)} - ${tx.description} (${tx.category})`
      );
      const truncated = label.length > 68 ? `${label.slice(0, 65)}...` : label;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(truncated, margin + 2, y);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(
        tx.type === 'income' ? 5 : 225,
        tx.type === 'income' ? 150 : 29,
        tx.type === 'income' ? 105 : 72
      );
      doc.text(
        pdfSafe(`${sign}${formatCurrency(tx.amount, txCurr)}`),
        pageW - margin,
        y,
        { align: 'right' }
      );
      y += 5.2;
    }
    if (report.transactions.length > 40) {
      ensureSpace(6);
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.text(
        pdfSafe(
          `... y ${report.transactions.length - 40} movimientos adicionales (exporta CSV para ver todos).`
        ),
        margin + 2,
        y
      );
      y += 6;
    }
  }

  // Upcoming Commitments
  if (report.upcomingLoans.length > 0 || report.upcomingSubscriptions.length > 0) {
    y += 3;
    ensureSpace(16);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Compromisos proximos 7 dias', margin, y);
    y += 5.5;

    for (const item of report.upcomingLoans) {
      ensureSpace(7);
      const loanCurr = getLoanCurrency(item.loan, currency);
      const prefix = item.loan.direction === 'granted' ? 'Cobro' : 'Pago';
      const sign = item.loan.direction === 'granted' ? '+' : '-';
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(
        pdfSafe(
          `${formatDateShort(item.installment.dueDate)} - ${prefix}: ${item.loan.title}`
        ),
        margin + 2,
        y
      );
      doc.setFont('helvetica', 'bold');
      doc.text(
        pdfSafe(`${sign}${formatCurrency(item.amountLeft, loanCurr)}`),
        pageW - margin,
        y,
        { align: 'right' }
      );
      y += 5.2;
    }

    for (const sub of report.upcomingSubscriptions) {
      ensureSpace(7);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(
        pdfSafe(
          `${formatDateShort(sub.nextBillingDate)} - Suscripcion: ${sub.name}`
        ),
        margin + 2,
        y
      );
      doc.setFont('helvetica', 'bold');
      doc.text(
        pdfSafe(`-${formatCurrency(sub.amount, currency)}`),
        pageW - margin,
        y,
        { align: 'right' }
      );
      y += 5.2;
    }
  }

  // Page footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(
      pdfSafe(`Kaudal - Creada por Nexowear.net  |  Pagina ${p} de ${totalPages}`),
      pageW / 2,
      pageH - 8,
      { align: 'center' }
    );
  }

  const filename = `kaudal-reporte-semanal-${report.fromDate}-a-${report.toDate}.pdf`;
  const blob = doc.output('blob');
  return { blob, filename };
}

export async function exportWeeklyReportPDF(
  report: WeeklyReportData,
  currency: CurrencyCode,
  accountsForLookup: FinancialAccount[] = report.accounts
): Promise<string> {
  const { blob, filename } = await buildWeeklyReportPDF(
    report,
    currency,
    accountsForLookup
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}
