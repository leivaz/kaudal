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
  neutralizeCsvCell,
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
    const safe = neutralizeCsvCell(val).replace(/"/g, '""');
    return `"${safe}"`;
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
  doc.roundedRect(margin, y, contentW, 29, 3, 3, 'F');
  doc.setFillColor(79, 70, 229);
  doc.roundedRect(margin + 5, y + 5.5, 44, 5.2, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('KAUDAL  |  REPORTE VISUAL', margin + 7, y + 9.1);

  doc.setFontSize(14.5);
  doc.text('Resumen Financiero Semanal', margin + 5, y + 17.2);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(
    pdfSafe(
      `Periodo: ${report.periodLabel}   |   ${report.txCount} movimientos   |   Moneda base: ${currency}`
    ),
    margin + 5,
    y + 23.8
  );
  y += 35;

  // Color-coded KPI Summary Grid (2x2)
  const kpis: {
    label: string;
    value: string;
    accent: [number, number, number];
    valueColor: [number, number, number];
  }[] = [
    {
      label: 'SALDO EN CUENTAS',
      value: formatCurrency(report.liquidCash, currency),
      accent: [79, 70, 229],
      valueColor: [15, 23, 42],
    },
    {
      label: 'PATRIMONIO NETO',
      value: formatCurrency(report.netWorth, currency),
      accent: [16, 185, 129],
      valueColor:
        report.netWorth >= 0 ? [5, 150, 105] : [225, 29, 72],
    },
    {
      label: 'INGRESOS DE LA SEMANA',
      value: `+${formatCurrency(report.incomeTotal, currency)}`,
      accent: [16, 185, 129],
      valueColor: [5, 150, 105],
    },
    {
      label: 'GASTOS DE LA SEMANA',
      value: `-${formatCurrency(report.expenseTotal, currency)}`,
      accent: [244, 63, 94],
      valueColor: [225, 29, 72],
    },
  ];
  const cardW = (contentW - 4) / 2;
  for (let i = 0; i < kpis.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = margin + col * (cardW + 4);
    const cy = y + row * 17.5;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, cy, cardW, 15, 2.2, 2.2, 'FD');
    doc.setFillColor(...kpis[i].accent);
    doc.roundedRect(cx, cy, 2.2, 15, 1, 1, 'F');

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text(pdfSafe(kpis[i].label), cx + 5, cy + 5.2);

    doc.setTextColor(...kpis[i].valueColor);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(pdfSafe(kpis[i].value), cx + 5, cy + 11.8);
  }
  y += 38;

  // Net Flow + Loans Strip
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(199, 210, 254);
  doc.roundedRect(margin, y, contentW, 9.5, 2, 2, 'FD');
  doc.setTextColor(49, 46, 129);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    pdfSafe(
      `Flujo neto semanal: ${report.netFlow >= 0 ? '+' : ''}${formatCurrency(
        report.netFlow,
        currency
      )}     |     Por cobrar: +${formatCurrency(
        report.receivableTotal,
        currency
      )}     |     Por pagar: -${formatCurrency(report.payableTotal, currency)}`
    ),
    pageW / 2,
    y + 6.1,
    { align: 'center' }
  );
  y += 15;

  // Visual Chart Block: Weekly Comparison Bar Chart + Expense Breakdown Bars
  ensureSpace(56);
  const chartBoxH = 50;
  const leftBoxW = (contentW - 4) * 0.48;
  const rightBoxW = (contentW - 4) * 0.52;
  const rightBoxX = margin + leftBoxW + 4;

  // Left Chart: Esta semana vs Semana anterior (Ingresos vs Gastos)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, leftBoxW, chartBoxH, 2.5, 2.5, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Comparativa semanal', margin + 4, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('Ingresos (verde) vs. Gastos (rojo)', margin + 4, y + 10.8);

  const chartMax = Math.max(
    report.incomeTotal,
    report.expenseTotal,
    report.prevIncomeTotal,
    report.prevExpenseTotal,
    1
  );
  const plotBottom = y + 40;
  const plotMaxH = 22;

  // Baseline & mid gridline
  doc.setDrawColor(226, 232, 240);
  doc.line(margin + 5, plotBottom, margin + leftBoxW - 5, plotBottom);
  doc.line(
    margin + 5,
    plotBottom - plotMaxH / 2,
    margin + leftBoxW - 5,
    plotBottom - plotMaxH / 2
  );

  const barW = 10;
  const drawBar = (
    bx: number,
    val: number,
    color: [number, number, number],
    shortLabel: string
  ) => {
    const bh = Math.max(val > 0 ? 1.8 : 0.6, (val / chartMax) * plotMaxH);
    doc.setFillColor(...color);
    doc.roundedRect(bx, plotBottom - bh, barW, bh, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(51, 65, 85);
    doc.text(pdfSafe(shortLabel), bx + barW / 2, plotBottom - bh - 1.5, {
      align: 'center',
    });
  };

  const g1x = margin + 12;
  const g2x = margin + leftBoxW * 0.56;
  drawBar(
    g1x,
    report.prevIncomeTotal,
    [110, 231, 183],
    formatCurrency(report.prevIncomeTotal, currency)
  );
  drawBar(
    g1x + 12,
    report.prevExpenseTotal,
    [253, 164, 175],
    formatCurrency(report.prevExpenseTotal, currency)
  );
  drawBar(
    g2x,
    report.incomeTotal,
    [16, 185, 129],
    formatCurrency(report.incomeTotal, currency)
  );
  drawBar(
    g2x + 12,
    report.expenseTotal,
    [244, 63, 94],
    formatCurrency(report.expenseTotal, currency)
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Sem. anterior', g1x + 11, plotBottom + 4.8, { align: 'center' });
  doc.text('Esta semana', g2x + 11, plotBottom + 4.8, { align: 'center' });

  // Right Chart: Top Expense Categories Visual Bars
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rightBoxX, y, rightBoxW, chartBoxH, 2.5, 2.5, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Gastos por categoria', rightBoxX + 4, y + 6.5);

  const catColors: [number, number, number][] = [
    [79, 70, 229],
    [16, 185, 129],
    [245, 158, 11],
    [244, 63, 94],
    [139, 92, 246],
  ];

  if (report.topExpenseCategories.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Sin gastos registrados en este periodo.',
      rightBoxX + 4,
      y + 22
    );
  } else {
    let cy = y + 12.5;
    const barTrackW = rightBoxW - 8;
    for (let idx = 0; idx < report.topExpenseCategories.length; idx++) {
      const cat = report.topExpenseCategories[idx];
      const color = catColors[idx % catColors.length];
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(30, 41, 59);
      const catLabel = pdfSafe(cat.category);
      doc.text(
        catLabel.length > 22 ? `${catLabel.slice(0, 20)}..` : catLabel,
        rightBoxX + 4,
        cy
      );
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(
        pdfSafe(`${formatCurrency(cat.amount, currency)} (${cat.pct}%)`),
        rightBoxX + rightBoxW - 4,
        cy,
        { align: 'right' }
      );

      // Track & colored fill bar
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(rightBoxX + 4, cy + 1.3, barTrackW, 2.3, 0.8, 0.8, 'F');
      const fillW = Math.max(2, (cat.pct / 100) * barTrackW);
      doc.setFillColor(...color);
      doc.roundedRect(rightBoxX + 4, cy + 1.3, fillW, 2.3, 0.8, 0.8, 'F');
      cy += 7.1;
    }
  }
  y += chartBoxH + 7;

  // Accounts Section with proportional balance bars
  ensureSpace(18);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Distribucion por cuenta', margin, y);
  y += 5;

  if (report.accounts.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Sin cuentas activas registradas.', margin, y);
    y += 6;
  } else {
    const maxAccPositive = Math.max(
      ...report.accounts.map((a) => Math.max(0, a.balance)),
      1
    );
    for (const acc of report.accounts) {
      ensureSpace(9.5);
      const accCurr = getAccountCurrency(acc, currency);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(pdfSafe(`${acc.name} (${accCurr})`), margin + 2, y);
      doc.text(
        pdfSafe(formatCurrency(acc.balance, accCurr)),
        pageW - margin,
        y,
        { align: 'right' }
      );

      // Visual bar
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(margin + 2, y + 1.5, contentW - 2, 2.2, 0.8, 0.8, 'F');
      const ratio = acc.balance > 0 ? Math.min(1, acc.balance / maxAccPositive) : 0;
      if (ratio > 0) {
        doc.setFillColor(79, 70, 229);
        doc.roundedRect(
          margin + 2,
          y + 1.5,
          Math.max(2.5, ratio * (contentW - 2)),
          2.2,
          0.8,
          0.8,
          'F'
        );
      }
      y += 7.2;
    }
  }
  y += 3;

  // Transactions Section (striped table)
  ensureSpace(18);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(
    pdfSafe(`Movimientos de la semana (${report.transactions.length})`),
    margin,
    y
  );
  y += 5;

  if (report.transactions.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Sin ingresos ni gastos registrados en este periodo.', margin, y);
    y += 6;
  } else {
    for (let i = 0; i < Math.min(report.transactions.length, 40); i++) {
      const tx = report.transactions[i];
      ensureSpace(7.5);
      if (i % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y - 3.6, contentW, 5.6, 'F');
      }
      const txCurr = getTransactionCurrency(tx, accountsForLookup, currency);
      const sign = tx.type === 'income' ? '+' : '-';
      const label = pdfSafe(
        `${formatDateShort(tx.date)}  |  ${tx.description} (${tx.category})`
      );
      const truncated = label.length > 68 ? `${label.slice(0, 65)}...` : label;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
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
        pageW - margin - 2,
        y,
        { align: 'right' }
      );
      y += 5.6;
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
