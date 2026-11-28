import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Copy,
  Download,
  History,
  Landmark,
  MessageCircle,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  FinanceState,
  Loan,
  LoanDirection,
  LoanInstallment,
  PaymentReceiptData,
} from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import {
  buildInterestVsPrincipalSummary,
  buildTopDebtorsSummary,
  buildWhatsAppReminderUrl,
  convertCurrency,
  diffDays,
  exportToCSV,
  formatDateShort,
  formatLoanWhatsAppMessage,
  getLoanCurrency,
  getLoanMetrics,
  getTodayISO,
  roundMoney,
} from '../utils/financeMath';
import { InterestVsPrincipalChart, TopDebtorsBarChart } from './Charts';

export type LoanFilter =
  | 'all'
  | 'received'
  | 'granted'
  | 'due_soon'
  | 'on_track'
  | 'overdue'
  | 'settled';

interface LoansViewProps {
  state: FinanceState;
  initialFilter?: LoanFilter;
  onOpenNewLoan: (direction?: LoanDirection) => void;
  onEditLoan: (loan: Loan) => void;
  onOpenPaymentModal: (loan: Loan, installment: LoanInstallment) => void;
  onOpenPostponeLoan?: (loan: Loan, installment?: LoanInstallment) => void;
  onDeleteLoan: (loanId: string) => void;
  onOpenReceipt?: (receipt: PaymentReceiptData) => void;
}

interface LoanHistoryRow {
  id: string;
  date: string;
  amount: number;
  note?: string;
  accountName?: string;
  receiptDataUrl?: string;
  remainingAfter: number;
}

export const LoansView: React.FC<LoansViewProps> = ({
  state,
  initialFilter = 'all',
  onOpenNewLoan,
  onEditLoan,
  onOpenPaymentModal,
  onOpenPostponeLoan,
  onDeleteLoan,
  onOpenReceipt,
}) => {
  const { maskMoney } = usePrivacy();
  const todayISO = getTodayISO();
  const [filter, setFilter] = useState<LoanFilter>(initialFilter);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    state.loans[0]?.id ?? null
  );
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>(
    {}
  );
  const [showSettledInTab, setShowSettledInTab] = useState(false);
  const [settledDirectionFilter, setSettledDirectionFilter] = useState<
    'all' | 'granted' | 'received'
  >('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [hideAlertBanner, setHideAlertBanner] = useState(false);
  const [showPortfolioCharts, setShowPortfolioCharts] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [copiedLoanId, setCopiedLoanId] = useState<string | null>(null);
  const [viewingLoanReceipt, setViewingLoanReceipt] = useState<{
    loan: Loan;
    receiptDataUrl: string;
  } | null>(null);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of state.accounts) map.set(acc.id, acc.name);
    return map;
  }, [state.accounts]);

  const enrichedLoans = useMemo(() => {
    return state.loans.map((loan) => {
      const metrics = getLoanMetrics(loan, todayISO);
      const totalInterest = roundMoney(
        loan.installments.reduce((sum, i) => sum + i.interest, 0)
      );
      const totalAmount = roundMoney(loan.principalAmount + totalInterest);
      const totalPaid = roundMoney(
        loan.installments.reduce((sum, i) => sum + i.paidAmount, 0)
      );
      const remainingTotal = Math.max(0, roundMoney(totalAmount - totalPaid));
      const dueDate =
        metrics.nextDue?.dueDate ??
        loan.installments[loan.installments.length - 1]?.dueDate ??
        loan.firstPaymentDate;
      const daysUntil = diffDays(todayISO, dueDate);
      const paidPct =
        totalAmount > 0
          ? Math.min(100, Math.max(0, (totalPaid / totalAmount) * 100))
          : 100;

      // Build chronological abono / payment history
      const rawEntries: {
        id: string;
        date: string;
        amount: number;
        note?: string;
        accountName?: string;
        receiptDataUrl?: string;
      }[] = [];

      for (const inst of loan.installments) {
        if (Array.isArray(inst.payments)) {
          for (const p of inst.payments) {
            if (p.amount > 0) {
              rawEntries.push({
                id: p.id,
                date: p.date,
                amount: p.amount,
                note: p.note,
                accountName: p.accountId
                  ? accountNameById.get(p.accountId)
                  : undefined,
                receiptDataUrl: p.receiptDataUrl,
              });
            }
          }
        }
      }

      // Fallback for loans paid before per-abono payments array was tracked
      if (rawEntries.length === 0 && totalPaid > 0) {
        const linkedTxs = state.transactions
          .filter(
            (tx) =>
              tx.loanId === loan.id &&
              tx.category !== 'Préstamos Otorgados' &&
              tx.category !== 'Préstamos Recibidos'
          )
          .sort((a, b) => a.date.localeCompare(b.date));

        if (linkedTxs.length > 0) {
          for (const tx of linkedTxs) {
            rawEntries.push({
              id: tx.id,
              date: tx.date,
              amount: tx.amount,
              note: tx.description,
              accountName: tx.accountId
                ? accountNameById.get(tx.accountId)
                : undefined,
            });
          }
        } else {
          for (const inst of loan.installments) {
            if (inst.paidAmount > 0) {
              rawEntries.push({
                id: `legacy-${inst.id}`,
                date: inst.paidDate ?? loan.startDate,
                amount: inst.paidAmount,
                note: 'Abono registrado',
              });
            }
          }
        }
      }

      rawEntries.sort((a, b) => a.date.localeCompare(b.date));

      let runningPaid = 0;
      const history: LoanHistoryRow[] = rawEntries.map((entry) => {
        runningPaid = roundMoney(runningPaid + entry.amount);
        return {
          ...entry,
          remainingAfter: Math.max(0, roundMoney(totalAmount - runningPaid)),
        };
      });

      const loanCurr: CurrencyCode = getLoanCurrency(loan, state.currency);
      const remainingBase = convertCurrency(
        remainingTotal,
        loanCurr,
        state.currency,
        state.exchangeRates
      );

      return {
        loan,
        loanCurrency: loanCurr,
        metrics,
        totalInterest,
        totalAmount,
        totalPaid,
        remainingTotal,
        remainingBase,
        dueDate,
        daysUntil,
        paidPct,
        history,
      };
    });
  }, [
    state.loans,
    state.transactions,
    state.currency,
    state.exchangeRates,
    accountNameById,
    todayISO,
  ]);

  const topDebtors = useMemo(
    () =>
      buildTopDebtorsSummary(
        state.loans,
        todayISO,
        state.currency,
        state.exchangeRates
      ),
    [state.loans, todayISO, state.currency, state.exchangeRates]
  );

  const interestSummary = useMemo(
    () =>
      buildInterestVsPrincipalSummary(
        state.loans,
        state.currency,
        state.exchangeRates
      ),
    [state.loans, state.currency, state.exchangeRates]
  );

  const totals = useMemo(() => {
    let payable = 0;
    let receivable = 0;

    for (const item of enrichedLoans) {
      if (item.loan.direction === 'received') {
        payable += item.remainingBase;
      } else {
        receivable += item.remainingBase;
      }
    }
    return {
      payable: roundMoney(payable),
      receivable: roundMoney(receivable),
    };
  }, [enrichedLoans]);

  const matchesSearchQuery = (loan: Loan, qRaw: string) => {
    const q = qRaw.trim().toLowerCase();
    if (!q) return true;
    const tagMatch = (loan.tags ?? []).some((t) => t.toLowerCase().includes(q));
    return (
      loan.title.toLowerCase().includes(q) ||
      loan.counterparty.toLowerCase().includes(q) ||
      (loan.notes ?? '').toLowerCase().includes(q) ||
      tagMatch
    );
  };

  const tabCounts = useMemo(() => {
    let allActive = 0;
    let grantedActive = 0;
    let receivedActive = 0;
    let dueSoon = 0;
    let onTrack = 0;
    let overdue = 0;
    let settled = 0;

    for (const { loan, metrics, daysUntil } of enrichedLoans) {
      if (metrics.isSettled) {
        settled += 1;
        continue;
      }
      allActive += 1;
      if (loan.direction === 'granted') grantedActive += 1;
      else receivedActive += 1;

      if (metrics.overdueInstallments.length > 0) {
        overdue += 1;
      } else {
        onTrack += 1;
        if (daysUntil >= 0 && daysUntil <= 7) dueSoon += 1;
      }
    }

    return {
      all: allActive,
      granted: grantedActive,
      received: receivedActive,
      due_soon: dueSoon,
      on_track: onTrack,
      overdue,
      settled,
    };
  }, [enrichedLoans]);

  const filteredLoans = useMemo(() => {
    const list = enrichedLoans.filter(({ loan, metrics, daysUntil }) => {
      if (filter === 'settled') {
        if (!metrics.isSettled) return false;
        if (
          settledDirectionFilter !== 'all' &&
          loan.direction !== settledDirectionFilter
        ) {
          return false;
        }
        return matchesSearchQuery(loan, search);
      }

      // Active-only tabs: hide settled loans from Todos, Por Cobrar, Por Pagar, etc.
      if (metrics.isSettled) return false;

      if (filter === 'received' && loan.direction !== 'received') return false;
      if (filter === 'granted' && loan.direction !== 'granted') return false;
      if (filter === 'overdue' && metrics.overdueInstallments.length === 0)
        return false;
      if (
        filter === 'due_soon' &&
        (metrics.overdueInstallments.length > 0 ||
          daysUntil < 0 ||
          daysUntil > 7)
      ) {
        return false;
      }
      if (filter === 'on_track' && metrics.overdueInstallments.length > 0) {
        return false;
      }
      return matchesSearchQuery(loan, search);
    });

    if (filter === 'settled') {
      return [...list].sort((a, b) => b.dueDate.localeCompare(a.dueDate));
    }

    return [...list].sort((a, b) => {
      const aOverdue = a.metrics.overdueInstallments.length > 0 ? 0 : 1;
      const bOverdue = b.metrics.overdueInstallments.length > 0 ? 0 : 1;
      if (aOverdue !== bOverdue) return aOverdue - bOverdue;
      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [enrichedLoans, filter, search, settledDirectionFilter]);

  const settledLoansInScope = useMemo(() => {
    if (filter !== 'all' && filter !== 'granted' && filter !== 'received') {
      return [];
    }
    return enrichedLoans
      .filter(({ loan, metrics }) => {
        if (!metrics.isSettled) return false;
        if (filter === 'granted' && loan.direction !== 'granted') return false;
        if (filter === 'received' && loan.direction !== 'received') return false;
        return matchesSearchQuery(loan, search);
      })
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  }, [enrichedLoans, filter, search]);

  const visibleSettledInTab =
    showSettledInTab || search.trim().length > 0 ? settledLoansInScope : [];

  const allDisplayedLoans = useMemo(
    () => [...filteredLoans, ...visibleSettledInTab],
    [filteredLoans, visibleSettledInTab]
  );

  const activeEntry =
    allDisplayedLoans.find((e) => e.loan.id === selectedId) ??
    allDisplayedLoans[0] ??
    null;

  const overdueLoansCount = useMemo(
    () =>
      enrichedLoans.filter(
        (x) => !x.metrics.isSettled && x.metrics.overdueInstallments.length > 0
      ).length,
    [enrichedLoans]
  );

  const activeLoansCount = useMemo(
    () => enrichedLoans.filter((x) => !x.metrics.isSettled).length,
    [enrichedLoans]
  );

  const collectedThisMonth = useMemo(() => {
    const ym = todayISO.slice(0, 7);
    let total = 0;
    for (const item of enrichedLoans) {
      let rawSum = 0;
      if (item.history.length > 0) {
        for (const h of item.history) {
          if (h.date.startsWith(ym)) rawSum += h.amount;
        }
      } else {
        for (const inst of item.loan.installments) {
          if (inst.paidDate?.startsWith(ym)) rawSum += inst.paidAmount;
        }
      }
      total += convertCurrency(
        rawSum,
        item.loanCurrency,
        state.currency,
        state.exchangeRates
      );
    }
    return roundMoney(total);
  }, [enrichedLoans, todayISO, state.currency, state.exchangeRates]);

  const handleExportLoansCSV = () => {
    const rows: (string | number)[][] = [
      [
        'Nombre',
        'Tipo',
        'Moneda',
        'Cantidad',
        'Monto del Interés',
        'Total',
        'Pagado',
        'Saldo Pendiente',
        'Fecha de Pago',
        'Estado',
      ],
    ];
    for (const item of enrichedLoans) {
      rows.push([
        item.loan.title,
        item.loan.direction === 'received' ? 'Por Pagar' : 'Por Cobrar',
        item.loanCurrency,
        item.loan.principalAmount,
        item.totalInterest,
        item.totalAmount,
        item.totalPaid,
        item.remainingTotal,
        item.dueDate,
        item.metrics.isSettled
          ? 'Cancelado'
          : item.totalPaid > 0
          ? 'Abono Parcial'
          : 'Pendiente',
      ]);
    }
    exportToCSV(`kaudal-prestamos-${todayISO}.csv`, rows);
  };

  const handleCopyWhatsAppMessage = async (
    item: (typeof enrichedLoans)[number]
  ) => {
    const msg = formatLoanWhatsAppMessage({
      loan: item.loan,
      remainingAmount: item.remainingTotal,
      dueDate: item.dueDate,
      currency: item.loanCurrency,
      isOverdue: !item.metrics.isSettled && item.daysUntil < 0,
    });
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedLoanId(item.loan.id);
      window.setTimeout(() => setCopiedLoanId(null), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleOpenRowReceipt = (
    item: (typeof enrichedLoans)[number],
    row: LoanHistoryRow
  ) => {
    if (!onOpenReceipt) return;
    const previousBalance = roundMoney(row.remainingAfter + row.amount);
    onOpenReceipt({
      id: row.id,
      loanId: item.loan.id,
      loanTitle: item.loan.title,
      counterparty: item.loan.counterparty,
      direction: item.loan.direction,
      paymentDate: row.date,
      amountPaid: row.amount,
      previousBalance,
      remainingBalance: row.remainingAfter,
      totalPaidToDate: item.totalPaid,
      totalLoanAmount: item.totalAmount,
      currency: item.loanCurrency,
      accountName: row.accountName,
      note: row.note,
      receiptDataUrl: row.receiptDataUrl,
      isSettled: row.remainingAfter <= 0.01,
    });
  };

  const toggleCardHistory = (loanId: string) => {
    setSelectedId(loanId);
    setExpandedHistoryIds((prev) => ({
      ...prev,
      [loanId]: !prev[loanId],
    }));
  };

  const renderHistoryBlock = (
    item: (typeof enrichedLoans)[number],
    history: LoanHistoryRow[],
    isSettled: boolean,
    isGranted: boolean,
    lastPaidDate?: string
  ) => (
    <div className="space-y-3">
      {history.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Aún no se han registrado abonos para este{' '}
          {isGranted ? 'cobro' : 'préstamo'}.
        </div>
      ) : (
        <div className="space-y-2.5">
          {history.map((row, idx) => (
            <div
              key={row.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-[#151F34]"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Abono #{idx + 1}
                  </span>
                  <span className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
                    {formatDateShort(row.date)}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                  {row.note ? row.note : isGranted ? 'Cobro recibido' : 'Pago efectuado'}
                  {row.accountName ? ` · ${row.accountName}` : ''}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                <div className="text-right font-mono tabular-nums">
                  <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                    +{maskMoney(row.amount, item.loanCurrency)}
                  </div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {row.remainingAfter <= 0.01
                      ? 'Cancelado'
                      : `Resta ${maskMoney(row.remainingAfter, item.loanCurrency)}`}
                  </div>
                </div>
                {onOpenReceipt && (
                  <button
                    type="button"
                    onClick={() => handleOpenRowReceipt(item, row)}
                    className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-indigo-600 transition-colors hover:border-indigo-400 dark:border-slate-700 dark:bg-[#0E1525] dark:text-indigo-400"
                    title="Ver comprobante de pago"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">
                      {row.receiptDataUrl ? 'Recibo + Foto' : 'Recibo'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {isSettled && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3.5 text-sm font-bold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-300">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>
            Deuda cancelada por completo
            {lastPaidDate ? ` · ${formatDateShort(lastPaidDate)}` : ''}
          </span>
        </div>
      )}
    </div>
  );

  const renderLoanCard = (item: (typeof enrichedLoans)[number]) => {
    const {
      loan,
      loanCurrency,
      metrics,
      totalInterest,
      totalAmount,
      remainingTotal,
      remainingBase,
      totalPaid,
      dueDate,
      daysUntil,
      paidPct,
      history,
    } = item;
    const isSelected = activeEntry?.loan.id === loan.id;
    const isGranted = loan.direction === 'granted';
    const isOverdue = !metrics.isSettled && daysUntil < 0;
    const isExpanded = Boolean(expandedHistoryIds[loan.id]);
    const isForeign = loanCurrency !== state.currency;
    const whatsappUrl =
      isGranted && !metrics.isSettled
        ? buildWhatsAppReminderUrl({
            loan,
            remainingAmount: remainingTotal,
            dueDate,
            currency: loanCurrency,
            isOverdue,
          })
        : null;

    return (
      <article
        key={loan.id}
        onClick={() => setSelectedId(loan.id)}
        className={`cursor-pointer rounded-3xl border p-5 transition-all ${
          isSelected
            ? 'border-indigo-600 bg-white shadow-md shadow-indigo-950/5 dark:border-indigo-500 dark:bg-[#0E1525]'
            : 'border-slate-200/80 bg-white hover:border-indigo-300 dark:border-slate-800/80 dark:bg-[#0E1525] dark:hover:border-slate-700'
        }`}
      >
        {/* Top Header Row: Icon + Name + Huge Pending Amount */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                isGranted
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'bg-amber-500 text-white shadow-sm'
              }`}
            >
              {isGranted ? (
                <ArrowUpRight className="h-6 w-6" />
              ) : (
                <ArrowDownLeft className="h-6 w-6" />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="truncate font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                {loan.title}
              </h3>
              <div className="mt-0.5 text-sm font-medium text-slate-500 dark:text-slate-400">
                {isGranted ? 'Por cobrar' : 'Por pagar'} · {loanCurrency}
                {loan.installments.length > 1
                  ? ` · ${
                      loan.installments.filter((i) => i.status === 'paid').length
                    }/${loan.installments.length} cuotas`
                  : ''}
                {loan.notes ? ` · ${loan.notes}` : ''}
              </div>
              {loan.tags && loan.tags.length > 0 && (
                <div className="mt-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  {loan.tags.map((t) => `#${t}`).join(' · ')}
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right font-mono tabular-nums">
            <div
              className={`text-xl font-bold sm:text-2xl ${
                metrics.isSettled
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : isGranted
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {maskMoney(remainingTotal, loanCurrency)}
            </div>
            {isForeign && remainingTotal > 0 && (
              <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                ≈ {maskMoney(remainingBase, state.currency)}
              </div>
            )}
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {metrics.isSettled
                ? 'Cancelado'
                : totalPaid > 0
                ? `Abono (${Math.round(paidPct)}%)`
                : 'Pendiente'}
            </div>
          </div>
        </div>

        {/* Summary Metrics Grid */}
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 px-3.5 py-3 dark:bg-[#151F34]">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Capital
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
              {maskMoney(loan.principalAmount, loanCurrency)}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Interés
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {maskMoney(totalInterest, loanCurrency)}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Abonado
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {maskMoney(totalPaid, loanCurrency)}
            </div>
          </div>
        </div>

        {/* Thick Progress Bar */}
        <div className="mt-3.5">
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all ${
                metrics.isSettled || isGranted
                  ? 'bg-emerald-500'
                  : 'bg-indigo-600 dark:bg-indigo-400'
              }`}
              style={{ width: `${Math.round(paidPct)}%` }}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="font-mono font-semibold tabular-nums text-slate-500 dark:text-slate-400">
              Total {maskMoney(totalAmount, loanCurrency)}
            </span>
            {metrics.isSettled ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                <span>Deuda cancelada</span>
              </span>
            ) : isOverdue ? (
              <span className="font-bold text-rose-600 dark:text-rose-400">
                Vencido hace {Math.abs(daysUntil)}d · {formatDateShort(dueDate)}
              </span>
            ) : (
              <span className="font-mono font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                {isGranted ? 'Cobrar' : 'Pagar'}: {formatDateShort(dueDate)}
              </span>
            )}
          </div>
        </div>

        {/* Direct Large Action Buttons Right Inside Card */}
        <div
          className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800"
          onClick={(e) => e.stopPropagation()}
        >
          {!metrics.isSettled && metrics.nextDue && (
            <button
              type="button"
              onClick={() => onOpenPaymentModal(loan, metrics.nextDue!)}
              className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold text-white shadow-sm transition-colors whitespace-nowrap ${
                isGranted
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{isGranted ? 'Abonar / Cobrar' : 'Abonar / Pagar'}</span>
            </button>
          )}

          {whatsappUrl && (
            <>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-[#25D366] px-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1ebe5d] whitespace-nowrap"
                title="Enviar recordatorio por WhatsApp"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyWhatsAppMessage(item)}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
                title="Copiar mensaje de recordatorio"
              >
                {copiedLoanId === loan.id ? (
                  <Check className="h-4 w-4 text-emerald-500" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>{copiedLoanId === loan.id ? 'Copiado' : 'Copiar'}</span>
              </button>
            </>
          )}

          {!metrics.isSettled && metrics.nextDue && onOpenPostponeLoan && (
            <button
              type="button"
              onClick={() =>
                onOpenPostponeLoan(loan, metrics.nextDue ?? undefined)
              }
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 text-sm font-semibold text-amber-800 transition-colors hover:border-amber-400 hover:bg-amber-100 whitespace-nowrap dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300"
              title="Posponer fecha de pago o cobro"
            >
              <CalendarClock className="h-4 w-4" />
              <span>Posponer</span>
            </button>
          )}

          {loan.receiptDataUrl && (
            <button
              type="button"
              onClick={() =>
                setViewingLoanReceipt({
                  loan,
                  receiptDataUrl: loan.receiptDataUrl!,
                })
              }
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-3.5 text-sm font-semibold text-indigo-700 transition-colors hover:border-indigo-400 hover:bg-indigo-100 whitespace-nowrap dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-indigo-300"
              title="Ver foto de recibo adjunta"
            >
              <Camera className="h-4 w-4" />
              <span>Ver recibo</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onEditLoan(loan)}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-indigo-400 hover:text-indigo-700 whitespace-nowrap dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
          >
            <Pencil className="h-4 w-4" />
            <span>Editar</span>
          </button>

          <button
            type="button"
            onClick={() => toggleCardHistory(loan.id)}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-indigo-400 hover:text-indigo-700 whitespace-nowrap dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200 xl:hidden"
          >
            <History className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>Historial ({history.length})</span>
            {isExpanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {confirmDeleteId === loan.id ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onDeleteLoan(loan.id);
                  setConfirmDeleteId(null);
                }}
                className="h-11 rounded-2xl bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-700"
              >
                Eliminar
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="h-11 rounded-2xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                No
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(loan.id)}
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
              aria-label="Eliminar registro"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Mobile Inline Expandable Payment History */}
        {isExpanded && (
          <div
            className="mt-4 space-y-4 border-t border-slate-200 pt-4 xl:hidden dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            {loan.receiptDataUrl && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-[#151F34]">
                <button
                  type="button"
                  onClick={() =>
                    setViewingLoanReceipt({
                      loan,
                      receiptDataUrl: loan.receiptDataUrl!,
                    })
                  }
                  className="flex min-w-0 items-center gap-3 text-left"
                >
                  <img
                    src={loan.receiptDataUrl}
                    alt={`Recibo de ${loan.title}`}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-700"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Comprobante del préstamo
                    </div>
                    <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      Toca para ampliar foto
                    </div>
                  </div>
                </button>
                <a
                  href={loan.receiptDataUrl}
                  download={`recibo-prestamo-${loan.id}.jpg`}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar</span>
                </a>
              </div>
            )}

            <div>
              <div className="mb-3 flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                  <History className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Historial de abonos ({history.length})
                </span>
              </div>
              {renderHistoryBlock(
                item,
                history,
                metrics.isSettled,
                isGranted,
                loan.installments[loan.installments.length - 1]?.paidDate
              )}
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-5">
      {/* Portfolio Summary Cards — Compact 2x2 Mobile Grid */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
        <div className="rounded-2xl bg-gradient-to-br from-[#0B1021] via-[#131D3B] to-[#1E1B4B] p-3.5 text-white shadow-sm sm:rounded-3xl sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-indigo-200/90 sm:text-sm">
              Saldo pendiente
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-indigo-300 sm:h-10 sm:w-10 sm:rounded-2xl">
              <Landmark className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
          </div>
          <div className="mt-1.5 font-display text-xl font-bold tabular-nums sm:mt-2 sm:text-3xl">
            {maskMoney(totals.receivable + totals.payable, state.currency)}
          </div>
          <div className="mt-1.5 text-[11px] font-medium text-slate-300 sm:mt-2 sm:text-xs">
            Cobrar {maskMoney(totals.receivable, state.currency)} · Pagar{' '}
            {maskMoney(totals.payable, state.currency)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:rounded-3xl sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 sm:text-sm dark:text-slate-300">
              Activos
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 sm:h-10 sm:w-10 sm:rounded-2xl dark:bg-indigo-950/60 dark:text-indigo-400">
              <Clock className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
          </div>
          <div className="mt-1.5 font-display text-xl font-bold tabular-nums text-slate-900 sm:mt-2 sm:text-3xl dark:text-white">
            {activeLoansCount}
          </div>
          <div className="mt-1 text-[11px] font-medium text-slate-500 sm:mt-1.5 sm:text-xs dark:text-slate-400">
            Pendientes de liquidar
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:rounded-3xl sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 sm:text-sm dark:text-slate-300">
              Vencidos
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 sm:h-10 sm:w-10 sm:rounded-2xl dark:bg-rose-950/60 dark:text-rose-400">
              <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
          </div>
          <div
            className={`mt-1.5 font-display text-xl font-bold tabular-nums sm:mt-2 sm:text-3xl ${
              overdueLoansCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {overdueLoansCount}
          </div>
          <div className="mt-1 text-[11px] font-medium text-slate-500 sm:mt-1.5 sm:text-xs dark:text-slate-400">
            {overdueLoansCount > 0
              ? 'Requieren atención'
              : 'Sin vencimientos'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:rounded-3xl sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 sm:text-sm dark:text-slate-300">
              Cobrado / Pagado mes
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 sm:h-10 sm:w-10 sm:rounded-2xl dark:bg-emerald-950/60 dark:text-emerald-400">
              <Coins className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
          </div>
          <div className="mt-1.5 font-display text-xl font-bold tabular-nums text-emerald-600 sm:mt-2 sm:text-3xl dark:text-emerald-400">
            {maskMoney(collectedThisMonth, state.currency)}
          </div>
          <div className="mt-1 text-[11px] font-medium text-slate-500 sm:mt-1.5 sm:text-xs dark:text-slate-400">
            Abonos de este mes
          </div>
        </div>
      </section>

      {/* Portfolio Charts: Top Debtors + Interest vs Principal */}
      {state.loans.length > 0 && (
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                <BarChart3 className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Rendimiento de Cartera y Avance de Cobros
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Deudores principales, capital recuperado e intereses cobrados.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPortfolioCharts((v) => !v)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
            >
              <span>{showPortfolioCharts ? 'Ocultar gráficos' : 'Ver gráficos'}</span>
              {showPortfolioCharts ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>

          {showPortfolioCharts && (
            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div>
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Top Deudores y Avance de Cobros
                </h3>
                <TopDebtorsBarChart
                  items={topDebtors}
                  currency={state.currency}
                  onSelectLoan={(loanId) => setSelectedId(loanId)}
                />
              </div>
              <div>
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Capital Recuperado vs. Intereses Ganados
                </h3>
                <InterestVsPrincipalChart
                  summary={interestSummary}
                  currency={state.currency}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Overdue Alert */}
      {overdueLoansCount > 0 && !hideAlertBanner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/80 px-4 py-3.5 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-center gap-2.5 text-sm font-bold">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>
              Tienes {overdueLoansCount} registro{overdueLoansCount > 1 ? 's' : ''}{' '}
              con fecha vencida.
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('overdue')}
              className="h-10 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700"
            >
              Ver vencidos
            </button>
            <button
              type="button"
              onClick={() => setHideAlertBanner(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/40"
              aria-label="Cerrar aviso"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Action Buttons + Filter Toolbar (Large Mobile Touch Targets) */}
      <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:justify-between">
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
            <button
              type="button"
              onClick={() => onOpenNewLoan('granted')}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm shadow-emerald-600/20 transition-colors hover:bg-emerald-700 whitespace-nowrap"
            >
              <ArrowUpRight className="h-5 w-5" />
              <span>Nuevo Cobro</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenNewLoan('received')}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 text-sm font-bold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 whitespace-nowrap dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Plus className="h-5 w-5" />
              <span>Nuevo Préstamo</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar nombre, nota o etiqueta..."
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none sm:w-60 dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={handleExportLoansCSV}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-indigo-400 whitespace-nowrap dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
            >
              <Download className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl bg-slate-100 p-1.5 dark:bg-[#151F34]">
          {(
            [
              ['all', 'Todos', tabCounts.all],
              ['granted', 'Por Cobrar', tabCounts.granted],
              ['received', 'Por Pagar', tabCounts.received],
              ['due_soon', 'Por vencer (7d)', tabCounts.due_soon],
              ['on_track', 'Al día', tabCounts.on_track],
              ['overdue', 'Vencidos', tabCounts.overdue],
              ['settled', 'Cancelados', tabCounts.settled],
            ] as [LoanFilter, string, number][]
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setFilter(key);
                setShowSettledInTab(false);
              }}
              className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors whitespace-nowrap sm:text-sm ${
                filter === key
                  ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <span>{label}</span>
              {count > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                    filter === key
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>

        {filter === 'settled' && tabCounts.settled > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Historial completo de deudas liquidadas ({tabCounts.settled})
            </span>
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#151F34]">
              {(
                [
                  ['all', 'Todos'],
                  ['granted', 'Cobrados'],
                  ['received', 'Pagados'],
                ] as const
              ).map(([dirKey, dirLabel]) => (
                <button
                  key={dirKey}
                  type="button"
                  onClick={() => setSettledDirectionFilter(dirKey)}
                  className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                    settledDirectionFilter === dirKey
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-[#0E1525] dark:text-indigo-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {dirLabel}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Split: Mobile-First Actionable Large Cards + Desktop Right Inspector */}
      {allDisplayedLoans.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-white py-16 text-center dark:border-slate-800 dark:bg-[#0E1525]">
          <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <Landmark className="h-7 w-7" />
          </span>
          <p className="text-base font-bold text-slate-800 dark:text-slate-100">
            {settledLoansInScope.length > 0
              ? '¡Todo al día! No hay saldos pendientes aquí.'
              : 'No hay registros en esta vista.'}
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {settledLoansInScope.length > 0
              ? `Tienes ${settledLoansInScope.length} registro${settledLoansInScope.length > 1 ? 's' : ''} ya cancelado${settledLoansInScope.length > 1 ? 's' : ''} guardado${settledLoansInScope.length > 1 ? 's' : ''} en el historial.`
              : 'Agrega un cobro o préstamo para llevar el historial de abonos.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {settledLoansInScope.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSettledInTab(true)}
                className="inline-flex h-11 items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 text-sm font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <History className="h-4 w-4" />
                <span>Ver historial cancelado ({settledLoansInScope.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onOpenNewLoan(filter === 'received' ? 'received' : 'granted')
              }
              className="inline-flex h-11 items-center gap-2 rounded-2xl bg-indigo-600 px-5 text-sm font-bold text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo Registro</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Card Column — Self-Contained Mobile-First Cards with Pay, Edit, WhatsApp & Expandable History */}
          <div className="space-y-4 xl:col-span-6">
            {filteredLoans.map(renderLoanCard)}

            {(filter === 'all' || filter === 'granted' || filter === 'received') &&
              settledLoansInScope.length > 0 && (
                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-[#0E1525]">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                        <CheckCircle2 className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="text-xs font-bold text-slate-800 sm:text-sm dark:text-slate-100">
                          Historial ya cancelado ({settledLoansInScope.length})
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {search.trim()
                            ? 'Coincidencias pagadas por completo'
                            : 'Personas que ya liquidaron el 100%'}
                        </div>
                      </div>
                    </div>

                    {!search.trim() && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowSettledInTab((v) => !v)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition-colors hover:border-indigo-400 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
                        >
                          <span>
                            {showSettledInTab ? 'Ocultar aquí' : 'Ver historial'}
                          </span>
                          {showSettledInTab ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {!showSettledInTab && (
                          <button
                            type="button"
                            onClick={() => {
                              setSettledDirectionFilter(
                                filter === 'granted'
                                  ? 'granted'
                                  : filter === 'received'
                                  ? 'received'
                                  : 'all'
                              );
                              setFilter('settled');
                            }}
                            className="inline-flex h-9 items-center rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700 dark:bg-indigo-500"
                          >
                            Ir a Cancelados
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {visibleSettledInTab.length > 0 && (
                    <div className="space-y-4">
                      {visibleSettledInTab.map(renderLoanCard)}
                    </div>
                  )}
                </div>
              )}
          </div>

          {/* Desktop Side Detail + Full Payment History Inspector */}
          {activeEntry && (
            <div className="hidden xl:col-span-6 xl:block">
              <div className="sticky top-20 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      {activeEntry.loan.direction === 'granted'
                        ? 'Por cobrar · Préstamo otorgado'
                        : 'Por pagar · Préstamo recibido'}{' '}
                      · {activeEntry.loanCurrency}
                    </div>
                    <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                      {activeEntry.loan.title}
                    </h2>
                    {activeEntry.loan.notes && (
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        {activeEntry.loan.notes}
                      </p>
                    )}
                    {activeEntry.loan.tags && activeEntry.loan.tags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {activeEntry.loan.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-lg bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeEntry.loan.direction === 'granted' &&
                      !activeEntry.metrics.isSettled && (
                        <>
                          <a
                            href={buildWhatsAppReminderUrl({
                              loan: activeEntry.loan,
                              remainingAmount: activeEntry.remainingTotal,
                              dueDate: activeEntry.dueDate,
                              currency: activeEntry.loanCurrency,
                              isOverdue: activeEntry.daysUntil < 0,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-11 items-center gap-2 rounded-2xl bg-[#25D366] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#1ebe5d]"
                          >
                            <MessageCircle className="h-4 w-4" />
                            <span>Recordar WhatsApp</span>
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyWhatsAppMessage(activeEntry)
                            }
                            className="inline-flex h-11 items-center gap-1.5 rounded-2xl border border-slate-200 px-3.5 text-xs font-bold text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:text-slate-200"
                          >
                            {copiedLoanId === activeEntry.loan.id ? (
                              <Check className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                            <span>
                              {copiedLoanId === activeEntry.loan.id
                                ? 'Copiado'
                                : 'Copiar aviso'}
                            </span>
                          </button>
                        </>
                      )}

                    {!activeEntry.metrics.isSettled &&
                      activeEntry.metrics.nextDue &&
                      onOpenPostponeLoan && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPostponeLoan(
                              activeEntry.loan,
                              activeEntry.metrics.nextDue ?? undefined
                            )
                          }
                          className="inline-flex h-11 items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 text-sm font-semibold text-amber-800 hover:border-amber-400 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300"
                        >
                          <CalendarClock className="h-4 w-4" />
                          <span>Posponer</span>
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => onEditLoan(activeEntry.loan)}
                      className="inline-flex h-11 items-center gap-2 rounded-2xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Pencil className="h-4 w-4" />
                      <span>Editar</span>
                    </button>

                    {!activeEntry.metrics.isSettled && activeEntry.metrics.nextDue && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPaymentModal(
                            activeEntry.loan,
                            activeEntry.metrics.nextDue!
                          )
                        }
                        className="inline-flex h-11 items-center gap-2 rounded-2xl bg-indigo-600 px-5 text-sm font-bold text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 whitespace-nowrap dark:bg-indigo-500 dark:hover:bg-indigo-600"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          {activeEntry.loan.direction === 'granted'
                            ? 'Registrar Cobro / Abono'
                            : 'Registrar Pago / Abono'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Core 4 Fields */}
                <div className="grid grid-cols-2 gap-5 border-b border-slate-200 py-5 sm:grid-cols-4 dark:border-slate-800">
                  <div>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Cantidad
                    </span>
                    <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                      {maskMoney(
                        activeEntry.loan.principalAmount,
                        activeEntry.loanCurrency
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Interés
                    </span>
                    <div className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      {maskMoney(activeEntry.totalInterest, activeEntry.loanCurrency)}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Total acordado
                    </span>
                    <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                      {maskMoney(activeEntry.totalAmount, activeEntry.loanCurrency)}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {activeEntry.loan.direction === 'granted'
                        ? 'Cuándo cobrar'
                        : 'Cuándo pagar'}
                    </span>
                    <div className="mt-1 inline-flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      <Calendar className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      <span>{formatDateShort(activeEntry.dueDate)}</span>
                    </div>
                  </div>
                </div>

                {/* Payment Status & Progress */}
                <div className="mt-5 space-y-4 border-b border-slate-200 pb-5 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Saldo pendiente actual
                      </div>
                      <div className="mt-0.5 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {maskMoney(
                          activeEntry.remainingTotal,
                          activeEntry.loanCurrency
                        )}
                      </div>
                      {activeEntry.loanCurrency !== state.currency &&
                        activeEntry.remainingTotal > 0 && (
                          <div className="mt-0.5 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                            ≈ {maskMoney(activeEntry.remainingBase, state.currency)} ({state.currency})
                          </div>
                        )}
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {activeEntry.loan.direction === 'granted'
                          ? 'Cobrado hasta hoy'
                          : 'Pagado hasta hoy'}
                      </div>
                      <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {maskMoney(activeEntry.totalPaid, activeEntry.loanCurrency)} (
                        {Math.round(activeEntry.paidPct)}%)
                      </div>
                    </div>
                  </div>

                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        activeEntry.metrics.isSettled ||
                        activeEntry.loan.direction === 'granted'
                          ? 'bg-emerald-500'
                          : 'bg-indigo-600 dark:bg-indigo-500'
                      }`}
                      style={{ width: `${Math.round(activeEntry.paidPct)}%` }}
                    />
                  </div>
                </div>

                {activeEntry.loan.receiptDataUrl && (
                  <div className="mt-5 border-b border-slate-200 pb-5 dark:border-slate-800">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <Camera className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        <span>Recibo / Comprobante adjunto</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setViewingLoanReceipt({
                              loan: activeEntry.loan,
                              receiptDataUrl: activeEntry.loan.receiptDataUrl!,
                            })
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-indigo-600 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#151F34] dark:text-indigo-400"
                        >
                          <span>Ampliar</span>
                        </button>
                        <a
                          href={activeEntry.loan.receiptDataUrl}
                          download={`recibo-prestamo-${activeEntry.loan.id}.jpg`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Descargar</span>
                        </a>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setViewingLoanReceipt({
                          loan: activeEntry.loan,
                          receiptDataUrl: activeEntry.loan.receiptDataUrl!,
                        })
                      }
                      className="block w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 transition-opacity hover:opacity-95 dark:border-slate-800 dark:bg-[#151F34]"
                    >
                      <img
                        src={activeEntry.loan.receiptDataUrl}
                        alt={`Recibo de ${activeEntry.loan.title}`}
                        referrerPolicy="no-referrer"
                        className="mx-auto max-h-48 w-full object-contain"
                      />
                    </button>
                  </div>
                )}

                {/* Chronological History of Abonos */}
                <div className="mt-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="inline-flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                      <History className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      <span>
                        Historial de abonos ({activeEntry.history.length})
                      </span>
                    </h3>
                  </div>

                  {renderHistoryBlock(
                    activeEntry,
                    activeEntry.history,
                    activeEntry.metrics.isSettled,
                    activeEntry.loan.direction === 'granted',
                    activeEntry.loan.installments[
                      activeEntry.loan.installments.length - 1
                    ]?.paidDate
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {viewingLoanReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-[2px]"
          onClick={() => setViewingLoanReceipt(null)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#0E1525]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                  {viewingLoanReceipt.loan.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {viewingLoanReceipt.loan.direction === 'granted'
                    ? 'Préstamo por cobrar'
                    : 'Préstamo por pagar'}{' '}
                  · {formatDateShort(viewingLoanReceipt.loan.startDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingLoanReceipt(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Cerrar visor"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[65vh] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-[#151F34]">
              <img
                src={viewingLoanReceipt.receiptDataUrl}
                alt={`Comprobante de ${viewingLoanReceipt.loan.title}`}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[62vh] w-auto object-contain"
              />
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <a
                href={viewingLoanReceipt.receiptDataUrl}
                download={`recibo-prestamo-${viewingLoanReceipt.loan.startDate}-${viewingLoanReceipt.loan.id}.jpg`}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="h-4 w-4" />
                <span>Descargar foto</span>
              </a>
              <button
                type="button"
                onClick={() => setViewingLoanReceipt(null)}
                className="h-11 rounded-xl bg-indigo-600 px-5 text-xs font-bold text-white hover:bg-indigo-700 dark:bg-indigo-500"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
