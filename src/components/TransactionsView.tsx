import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckSquare,
  ChevronDown,
  Copy,
  Download,
  FileSpreadsheet,
  Filter,
  Gauge,
  Image as ImageIcon,
  Landmark,
  MoreVertical,
  Pencil,
  PiggyBank,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Square,
  Tag,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  FinancialAccount,
  FinanceState,
  QuickTemplate,
  Transaction,
  TransactionCategory,
} from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import {
  convertCurrency,
  exportToCSV,
  formatDateShort,
  getAccountCurrency,
  getTodayISO,
  getTransactionCurrency,
  getTxAmountInBase,
  roundMoney,
} from '../utils/financeMath';
import {
  DateRangePreset,
  describeDateRange,
  getMonthBounds,
  resolveDateBounds,
} from '../utils/dateRange';
import { DateRangeBar } from './DateRangeBar';
import {
  getCategoryVisual,
  getExpenseCategories,
  getIncomeCategories,
} from '../utils/categoryVisuals';

interface TransactionsViewProps {
  state: FinanceState;
  initialAccountFilter?: string;
  onAccountFilterChange?: (accountId: string) => void;
  onOpenNewTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDuplicateTransaction?: (tx: Transaction) => void;
  onDeleteTransaction: (txId: string) => void;
  onOpenNewAccount: () => void;
  onEditAccount: (acc: FinancialAccount) => void;
  onOpenTransfer: () => void;
  onRunQuickTemplate?: (tpl: QuickTemplate) => void;
  onOpenRecurringModal?: (
    tab?: 'templates' | 'recurring' | 'categorization'
  ) => void;
  onOpenBankImport?: () => void;
  onOpenCustomCategories?: () => void;
  onOpenBudgets?: () => void;
  onBulkUpdateCategory?: (
    txIds: string[],
    category: TransactionCategory
  ) => Promise<void> | void;
  onBulkAddTag?: (txIds: string[], tag: string) => Promise<void> | void;
  onBulkDeleteTransactions?: (txIds: string[]) => Promise<void> | void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  state,
  initialAccountFilter = 'all',
  onAccountFilterChange,
  onOpenNewTransaction,
  onEditTransaction,
  onDuplicateTransaction,
  onDeleteTransaction,
  onOpenNewAccount,
  onEditAccount,
  onOpenTransfer,
  onRunQuickTemplate,
  onOpenRecurringModal,
  onOpenBankImport,
  onOpenCustomCategories,
  onOpenBudgets,
  onBulkUpdateCategory,
  onBulkAddTag,
  onBulkDeleteTransactions,
}) => {
  const { maskMoney } = usePrivacy();
  const todayISO = getTodayISO();
  const currentYM = todayISO.slice(0, 7);
  const monthBounds = useMemo(() => getMonthBounds(currentYM), [currentYM]);

  const [typeFilter, setTypeFilter] = useState<
    'all' | 'income' | 'expense' | 'transfer'
  >('all');
  const [accountFilter, setAccountFilter] = useState<string>(initialAccountFilter);
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [preset, setPreset] = useState<DateRangePreset>('month');
  const [customFrom, setCustomFrom] = useState(monthBounds.start);
  const [customTo, setCustomTo] = useState(monthBounds.end);
  const [search, setSearch] = useState('');
  const [viewingReceiptTx, setViewingReceiptTx] = useState<Transaction | null>(
    null
  );
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState<TransactionCategory>('Alimentación');
  const [bulkTagInput, setBulkTagInput] = useState('');
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const toolsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAccountFilter(initialAccountFilter);
  }, [initialAccountFilter]);

  useEffect(() => {
    if (!toolsMenuOpen && !openRowMenuId) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        toolsMenuOpen &&
        toolsMenuRef.current &&
        !toolsMenuRef.current.contains(e.target as Node)
      ) {
        setToolsMenuOpen(false);
      }
      if (openRowMenuId) {
        const target = e.target as HTMLElement | null;
        if (!target?.closest('[data-tx-row-menu]')) {
          setOpenRowMenuId(null);
        }
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsMenuOpen(false);
        setOpenRowMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [toolsMenuOpen, openRowMenuId]);

  const updateAccountFilter = (nextId: string) => {
    setAccountFilter(nextId);
    onAccountFilterChange?.(nextId);
  };

  const allCategoryOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...getExpenseCategories(state.customCategories),
          ...getIncomeCategories(state.customCategories),
        ])
      ),
    [state.customCategories]
  );

  const { fromDate, toDate, isAll } = useMemo(
    () => resolveDateBounds(preset, customFrom, customTo, todayISO),
    [preset, customFrom, customTo, todayISO]
  );

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const tx of state.transactions) {
      for (const tag of tx.tags ?? []) {
        if (tag.trim()) set.add(tag.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [state.transactions]);

  const filteredTx = useMemo(() => {
    const seenTransferGroups = new Set<string>();
    return [...state.transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((tx) => {
        if (typeFilter === 'transfer' && !tx.isTransfer) return false;
        if (
          (typeFilter === 'income' || typeFilter === 'expense') &&
          (tx.isTransfer || tx.type !== typeFilter)
        ) {
          return false;
        }
        if (accountFilter !== 'all' && tx.accountId !== accountFilter) {
          return false;
        }
        if (!isAll && (tx.date < fromDate || tx.date > toDate)) return false;
        if (selectedTag !== 'all' && !(tx.tags ?? []).includes(selectedTag)) {
          return false;
        }
        if (search.trim()) {
          const q = search.toLowerCase();
          const match =
            tx.description.toLowerCase().includes(q) ||
            tx.category.toLowerCase().includes(q) ||
            (tx.notes ?? '').toLowerCase().includes(q) ||
            (tx.tags ?? []).some((t) => t.toLowerCase().includes(q));
          if (!match) return false;
        }
        // When viewing all accounts, collapse paired transfer legs into one clear entry
        if (accountFilter === 'all' && tx.isTransfer && tx.transferGroupId) {
          if (seenTransferGroups.has(tx.transferGroupId)) return false;
          // Prefer keeping the origin ('expense') leg if present
          if (tx.type === 'income') {
            const hasOriginLeg = state.transactions.some(
              (other) =>
                other.transferGroupId === tx.transferGroupId &&
                other.type === 'expense'
            );
            if (hasOriginLeg) return false;
          }
          seenTransferGroups.add(tx.transferGroupId);
        }
        return true;
      });
  }, [
    state.transactions,
    typeFilter,
    accountFilter,
    selectedTag,
    isAll,
    fromDate,
    toDate,
    search,
  ]);

  const totals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const tx of filteredTx) {
      if (tx.isTransfer) continue;
      const amtBase = getTxAmountInBase(
        tx,
        state.accounts,
        state.currency,
        state.exchangeRates
      );
      if (tx.type === 'income') inc += amtBase;
      else exp += amtBase;
    }
    return { inc, exp, net: inc - exp };
  }, [filteredTx, state.accounts, state.currency, state.exchangeRates]);

  const accountNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of state.accounts) map.set(a.id, a.name);
    return map;
  }, [state.accounts]);

  const selectedAccountSummary = useMemo(() => {
    if (accountFilter === 'all') return null;
    const acc = state.accounts.find((a) => a.id === accountFilter);
    if (!acc) return null;
    const accCurr = getAccountCurrency(acc, state.currency);
    let inflows = 0;
    let outflows = 0;
    for (const tx of filteredTx) {
      const txCurr = getTransactionCurrency(tx, state.accounts, state.currency);
      const amt =
        txCurr === accCurr
          ? tx.amount
          : convertCurrency(tx.amount, txCurr, accCurr, state.exchangeRates);
      if (tx.type === 'income') inflows += amt;
      else outflows += amt;
    }
    return {
      account: acc,
      currency: accCurr,
      inflows: roundMoney(inflows),
      outflows: roundMoney(outflows),
      net: roundMoney(inflows - outflows),
      count: filteredTx.length,
    };
  }, [accountFilter, state.accounts, state.currency, state.exchangeRates, filteredTx]);

  const groupedByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        income: number;
        expense: number;
        items: typeof filteredTx;
      }
    >();
    for (const tx of filteredTx) {
      const entry = map.get(tx.date) ?? {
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
        if (tx.type === 'income') entry.income += amtBase;
        else entry.expense += amtBase;
      }
      entry.items.push(tx);
      map.set(tx.date, entry);
    }
    return Array.from(map.values());
  }, [filteredTx, state.accounts, state.currency, state.exchangeRates]);

  const handleExportCSV = () => {
    const rows: (string | number)[][] = [
      [
        'Fecha',
        'Descripción',
        'Categoría',
        'Tipo',
        'Moneda',
        'Recurrente',
        'Monto',
      ],
      ...filteredTx.map((tx) => {
        const txCurr = getTransactionCurrency(tx, state.accounts, state.currency);
        return [
          tx.date,
          tx.description,
          tx.category,
          tx.isTransfer
            ? 'Transferencia'
            : tx.type === 'income'
            ? 'Ingreso'
            : 'Gasto',
          txCurr,
          tx.recurring ? 'Sí' : 'No',
          tx.type === 'income' ? tx.amount : -tx.amount,
        ];
      }),
    ];
    exportToCSV(`kaudal-movimientos-${todayISO}.csv`, rows);
  };

  const quickTemplates = state.quickTemplates ?? [];
  const activeRecurringCount = (state.recurringRules ?? []).filter(
    (r) => r.status === 'active'
  ).length;

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const visibleIds = useMemo(() => filteredTx.map((t) => t.id), [filteredTx]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIdSet.has(id));

  const toggleSelectionMode = () => {
    setSelectionMode((prev) => {
      if (prev) {
        setSelectedIds([]);
        setConfirmBulkDelete(false);
      }
      return !prev;
    });
  };

  const toggleSelectTx = (id: string) => {
    setConfirmBulkDelete(false);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    setConfirmBulkDelete(false);
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleRunBulkCategory = async () => {
    if (!onBulkUpdateCategory || selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await onBulkUpdateCategory(selectedIds, bulkCategory);
      setSelectedIds([]);
      setSelectionMode(false);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleRunBulkTag = async () => {
    const clean = bulkTagInput.trim().replace(/^#/, '').slice(0, 32);
    if (!onBulkAddTag || selectedIds.length === 0 || !clean || bulkBusy) return;
    setBulkBusy(true);
    try {
      await onBulkAddTag(selectedIds, clean);
      setBulkTagInput('');
      setSelectedIds([]);
      setSelectionMode(false);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleRunBulkDelete = async () => {
    if (!onBulkDeleteTransactions || selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await onBulkDeleteTransactions(selectedIds);
      setSelectedIds([]);
      setConfirmBulkDelete(false);
      setSelectionMode(false);
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Interactive Account Filter Chips */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-4 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Filtrar por cuenta ({state.accounts.length})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {state.accounts.length >= 2 && (
              <button
                type="button"
                onClick={onOpenTransfer}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#151F34]"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>Transferir</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewAccount}
              className="inline-flex h-9 items-center gap-1 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Cuenta</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => updateAccountFilter('all')}
            className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors whitespace-nowrap ${
              accountFilter === 'all'
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs dark:border-indigo-500 dark:bg-indigo-500'
                : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-indigo-400 dark:border-slate-800 dark:bg-[#151F34] dark:text-slate-200'
            }`}
          >
            <span>Todas las cuentas</span>
          </button>

          {state.accounts.map((acc) => {
            const accCurr = getAccountCurrency(acc, state.currency);
            const isActive = accountFilter === acc.id;
            const Icon =
              acc.type === 'cash'
                ? Wallet
                : acc.type === 'savings'
                ? PiggyBank
                : Landmark;
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => updateAccountFilter(isActive ? 'all' : acc.id)}
                className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-left transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs dark:border-indigo-500 dark:bg-indigo-500'
                    : 'border-slate-200/90 bg-slate-50/80 text-slate-800 hover:border-indigo-400 dark:border-slate-800 dark:bg-[#151F34] dark:text-slate-100'
                }`}
              >
                <Icon
                  className="h-3.5 w-3.5 shrink-0"
                  style={isActive ? undefined : { color: acc.accentColor }}
                />
                <span className="text-xs font-bold">{acc.name}</span>
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    isActive
                      ? 'text-indigo-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {maskMoney(acc.balance, accCurr)}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Plantillas rápidas de 1 toque + Recurrentes */}
      {(onRunQuickTemplate || onOpenRecurringModal) && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-500" />
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Plantillas rápidas (1 toque)
              </h2>
              {activeRecurringCount > 0 && (
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  · {activeRecurringCount} regla
                  {activeRecurringCount > 1 ? 's' : ''} automática
                  {activeRecurringCount > 1 ? 's' : ''}
                </span>
              )}
            </div>
            {onOpenRecurringModal && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenRecurringModal('templates')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:text-slate-200"
                >
                  <Zap className="h-3.5 w-3.5 text-amber-500" />
                  <span>Gestionar</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRecurringModal('recurring')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300"
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>Recurrentes ({activeRecurringCount})</span>
                </button>
              </div>
            )}
          </div>

          {quickTemplates.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Crea atajos para tus gastos o ingresos más frecuentes (café, gasolina, salario) y regístralos con un solo clic.
            </p>
          ) : (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {quickTemplates.map((tpl) => {
                const tplAcc = tpl.accountId
                  ? state.accounts.find((a) => a.id === tpl.accountId)
                  : undefined;
                const tplCurr =
                  tpl.currency ?? getAccountCurrency(tplAcc, state.currency);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onRunQuickTemplate?.(tpl)}
                    className="flex h-11 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:border-indigo-500 hover:bg-indigo-50/50 whitespace-nowrap dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-100"
                  >
                    <span
                      className={`font-mono font-bold ${
                        tpl.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {tpl.type === 'income' ? '+' : '-'}
                      {maskMoney(tpl.amount, tplCurr)}
                    </span>
                    <span>{tpl.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Date Range Filter */}
      <DateRangeBar
        preset={preset}
        fromDate={fromDate}
        toDate={toDate}
        allowAll
        title="Filtrar movimientos por fechas"
        onChange={({ preset: nextPreset, customFrom: f, customTo: t }) => {
          setPreset(nextPreset);
          setCustomFrom(f);
          setCustomTo(t);
        }}
      />

      {/* Top Summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Ingresos ({describeDateRange(preset, fromDate, toDate)})
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              +{maskMoney(totals.inc, state.currency)}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
            <TrendingUp className="h-5 w-5" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Egresos filtrados
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
              -{maskMoney(totals.exp, state.currency)}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
            <TrendingDown className="h-5 w-5" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Balance del periodo
            </div>
            <div
              className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                totals.net >= 0
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {maskMoney(totals.net, state.currency)}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <Filter className="h-5 w-5" />
          </span>
        </div>
      </section>

      {/* Ledger Section */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-3.5 sm:p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1 dark:bg-[#151F34]">
            {(
              [
                ['all', 'Todos'],
                ['income', 'Ingresos'],
                ['expense', 'Gastos'],
                ['transfer', 'Transferencias'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTypeFilter(k)}
                className={`h-10 shrink-0 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap sm:text-sm ${
                  typeFilter === k
                    ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar movimiento, nota o etiqueta..."
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none sm:w-56 dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
            </div>

            {onOpenBudgets && (
              <button
                type="button"
                onClick={onOpenBudgets}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-slate-50 whitespace-nowrap sm:px-3.5 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#151F34]"
                title="Configurar presupuestos mensuales por categoría"
              >
                <Gauge className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span className="hidden sm:inline">Presupuestos</span>
              </button>
            )}

            {(onBulkUpdateCategory || onBulkAddTag || onBulkDeleteTransactions) && (
              <button
                type="button"
                onClick={toggleSelectionMode}
                className={`inline-flex h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:px-3.5 ${
                  selectionMode
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 text-slate-700 hover:border-indigo-300 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#151F34]'
                }`}
              >
                <CheckSquare className="h-4 w-4" />
                <span>{selectionMode ? 'Salir lote' : 'Selección'}</span>
              </button>
            )}

            {/* Grouped Secondary Tools Menu */}
            <div ref={toolsMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setToolsMenuOpen((v) => !v)}
                aria-expanded={toolsMenuOpen}
                className={`inline-flex h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:px-3.5 ${
                  toolsMenuOpen
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 text-slate-700 hover:border-indigo-300 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#151F34]'
                }`}
              >
                <Wrench className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>Herramientas</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    toolsMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {toolsMenuOpen && (
                <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-white/70 bg-white/95 p-1.5 shadow-[0_16px_40px_rgba(15,23,42,0.16)] backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-[#0E1525]/95 dark:shadow-[0_16px_44px_rgba(0,0,0,0.6)]">
                  {onOpenCustomCategories && (
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        onOpenCustomCategories();
                      }}
                      className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <Tag className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      <span>Categorías personalizadas</span>
                    </button>
                  )}

                  {onOpenRecurringModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        onOpenRecurringModal('categorization');
                      }}
                      className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      <span>Reglas auto-categoría</span>
                    </button>
                  )}

                  {onOpenBankImport && (
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        onOpenBankImport();
                      }}
                      className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      <span>Importar extracto CSV</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      handleExportCSV();
                    }}
                    className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    <Download className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <span>Exportar movimientos CSV</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenNewTransaction}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap dark:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo</span>
            </button>
          </div>
        </div>

        {selectedAccountSummary && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/30">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                style={{ backgroundColor: selectedAccountSummary.account.accentColor }}
              >
                <Wallet className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                  {selectedAccountSummary.account.name} ·{' '}
                  <span className="font-mono">
                    {maskMoney(
                      selectedAccountSummary.account.balance,
                      selectedAccountSummary.currency
                    )}
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {selectedAccountSummary.count} movimiento
                  {selectedAccountSummary.count === 1 ? '' : 's'} en esta cuenta (incluye transferencias)
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs font-bold tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400">
                +{maskMoney(selectedAccountSummary.inflows, selectedAccountSummary.currency)}
              </span>
              <span className="text-rose-700 dark:text-rose-400">
                -{maskMoney(selectedAccountSummary.outflows, selectedAccountSummary.currency)}
              </span>
              <span
                className={
                  selectedAccountSummary.net >= 0
                    ? 'text-indigo-700 dark:text-indigo-300'
                    : 'text-rose-700 dark:text-rose-400'
                }
              >
                Neto: {selectedAccountSummary.net >= 0 ? '+' : ''}
                {maskMoney(selectedAccountSummary.net, selectedAccountSummary.currency)}
              </span>
              <button
                type="button"
                onClick={() => onEditAccount(selectedAccountSummary.account)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 font-sans text-[11px] font-semibold text-slate-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-[#0E1525] dark:text-slate-200"
              >
                <Pencil className="h-3 w-3" />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={() => updateAccountFilter('all')}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 font-sans text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-[#0E1525] dark:text-indigo-300"
              >
                <X className="h-3 w-3" />
                <span>Ver todas</span>
              </button>
            </div>
          </div>
        )}

        {selectionMode && (
          <div className="mb-4 space-y-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-indigo-900 dark:text-indigo-200">
                  {selectedIds.length} seleccionado{selectedIds.length === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  className="h-9 rounded-lg border border-indigo-200 bg-white px-3 font-semibold text-indigo-700 hover:bg-indigo-100/60 dark:border-indigo-800 dark:bg-[#0E1525] dark:text-indigo-300"
                >
                  {allVisibleSelected
                    ? 'Deseleccionar visibles'
                    : `Seleccionar visibles (${visibleIds.length})`}
                </button>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIds([]);
                      setConfirmBulkDelete(false);
                    }}
                    className="h-9 rounded-lg px-2.5 font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300"
                  >
                    Limpiar
                  </button>
                )}
              </div>

              {selectedIds.length > 0 && onBulkDeleteTransactions && (
                <div className="flex items-center gap-2">
                  {confirmBulkDelete ? (
                    <>
                      <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                        ¿Borrar {selectedIds.length}?
                      </span>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={handleRunBulkDelete}
                        className="h-10 rounded-xl bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {bulkBusy ? 'Borrando...' : 'Sí, eliminar'}
                      </button>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => setConfirmBulkDelete(false)}
                        className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-200"
                      >
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setConfirmBulkDelete(true)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Eliminar ({selectedIds.length})</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {selectedIds.length > 0 && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {onBulkUpdateCategory && (
                  <div className="flex items-center gap-2">
                    <select
                      value={bulkCategory}
                      onChange={(e) =>
                        setBulkCategory(e.target.value as TransactionCategory)
                      }
                      aria-label="Nueva categoría en lote"
                      className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    >
                      {allCategoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={handleRunBulkCategory}
                      className="h-11 shrink-0 rounded-xl bg-indigo-600 px-3.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500"
                    >
                      Aplicar categoría
                    </button>
                  </div>
                )}

                {onBulkAddTag && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={32}
                      value={bulkTagInput}
                      onChange={(e) => setBulkTagInput(e.target.value)}
                      placeholder="Etiqueta (ej. Viaje, Trabajo)"
                      className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={bulkBusy || !bulkTagInput.trim()}
                      onClick={handleRunBulkTag}
                      className="h-11 shrink-0 rounded-xl border border-indigo-300 bg-white px-3.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-700 dark:bg-[#0E1525] dark:text-indigo-300"
                    >
                      + #Etiqueta
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {allTags.length > 0 && (
          <div className="mb-4 flex items-center gap-1.5 overflow-x-auto pb-1">
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Tag className="h-3.5 w-3.5" />
              Etiquetas:
            </span>
            <button
              type="button"
              onClick={() => setSelectedTag('all')}
              className={`h-9 shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                selectedTag === 'all'
                  ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                  : 'bg-slate-100 text-slate-600 dark:bg-[#151F34] dark:text-slate-300'
              }`}
            >
              Todas
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  setSelectedTag((prev) => (prev === tag ? 'all' : tag))
                }
                className={`h-9 shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedTag === tag
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-300'
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}

        {filteredTx.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 py-14 text-center dark:border-slate-800">
            <p className="text-base font-medium text-slate-600 dark:text-slate-300">
              No hay movimientos que coincidan con el periodo o búsqueda.
            </p>
            <button
              type="button"
              onClick={onOpenNewTransaction}
              className="mt-4 inline-flex h-12 items-center gap-2 rounded-2xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-700"
            >
              <Plus className="h-5 w-5" />
              <span>Registrar Movimiento</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map((group) => (
              <div
                key={group.date}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5 sm:rounded-3xl sm:p-4 dark:border-slate-800 dark:bg-[#141D31]"
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 px-1 pb-2 dark:border-slate-800">
                  <span className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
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

                <div className="space-y-2.5">
                  {group.items.map((tx) => {
                    const isInc = tx.type === 'income';
                    const isTransfer = Boolean(tx.isTransfer);
                    const isSelected = selectedIdSet.has(tx.id);
                    const visual = getCategoryVisual(
                      tx.category,
                      0,
                      state.customCategories
                    );
                    const CatIcon = isTransfer ? ArrowRightLeft : visual.icon;
                    const accName = tx.accountId
                      ? accountNameById.get(tx.accountId)
                      : undefined;
                    const counterpartyAccName = tx.transferAccountId
                      ? accountNameById.get(tx.transferAccountId)
                      : undefined;
                    const txCurr = getTransactionCurrency(
                      tx,
                      state.accounts,
                      state.currency
                    );
                    const isForeignTx = txCurr !== state.currency;
                    const baseEquiv = isForeignTx
                      ? getTxAmountInBase(
                          tx,
                          state.accounts,
                          state.currency,
                          state.exchangeRates
                        )
                      : tx.amount;
                    const hasNotesOrTags = Boolean(
                      tx.notes ||
                        (tx.tags && tx.tags.length > 0) ||
                        tx.receiptDataUrl
                    );

                    const transferLabel =
                      isTransfer && accName && counterpartyAccName
                        ? tx.type === 'expense'
                          ? `${accName} → ${counterpartyAccName}`
                          : `${counterpartyAccName} → ${accName}`
                        : null;

                    const rowMenuOpen = openRowMenuId === tx.id;

                    return (
                      <div
                        key={tx.id}
                        onClick={() => {
                          if (selectionMode) {
                            toggleSelectTx(tx.id);
                          } else {
                            onEditTransaction(tx);
                          }
                        }}
                        className={`cursor-pointer rounded-2xl p-3 shadow-xs transition-colors sm:px-4 sm:py-3.5 ${
                          isSelected
                            ? 'bg-indigo-50/70 ring-2 ring-indigo-500 dark:bg-indigo-950/35 dark:ring-indigo-400'
                            : 'bg-white hover:bg-slate-50/70 dark:bg-[#0E1525] dark:hover:bg-[#131C31]'
                        }`}
                      >
                        {/* Row 1: Optional Selection Checkbox + Category Icon + Full Readable Title/Meta + Amount + Compact Mobile Menu */}
                        <div className="flex items-start justify-between gap-2.5 sm:items-center sm:gap-3">
                          <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                            {selectionMode && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleSelectTx(tx.id);
                                }}
                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                                aria-label={
                                  isSelected
                                    ? `Deseleccionar ${tx.description}`
                                    : `Seleccionar ${tx.description}`
                                }
                              >
                                {isSelected ? (
                                  <CheckSquare className="h-5 w-5" />
                                ) : (
                                  <Square className="h-5 w-5 text-slate-400" />
                                )}
                              </button>
                            )}
                            <span
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-xs sm:h-11 sm:w-11"
                              style={{
                                backgroundColor: isTransfer
                                  ? '#0EA5E9'
                                  : visual.color,
                              }}
                            >
                              <CatIcon className="h-5 w-5" />
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="line-clamp-2 font-display text-sm font-bold leading-snug text-slate-900 sm:text-base dark:text-white">
                                {tx.description}
                              </div>
                              <div className="mt-0.5 text-xs font-medium text-slate-500 sm:text-sm dark:text-slate-400">
                                {isTransfer
                                  ? `Transferencia${transferLabel ? ` · ${transferLabel}` : ''}`
                                  : `${tx.category}${accName ? ` · ${accName}` : ''}`}
                                {tx.recurring ? ' · Recurrente' : ''}
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex shrink-0 items-center gap-1.5 sm:gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="text-right font-mono tabular-nums">
                              <div
                                className={`text-sm font-bold sm:text-lg ${
                                  isTransfer && accountFilter === 'all'
                                    ? 'text-sky-600 dark:text-sky-400'
                                    : isInc
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                {isTransfer && accountFilter === 'all'
                                  ? ''
                                  : isInc
                                  ? '+'
                                  : '-'}
                                {maskMoney(tx.amount, txCurr)}
                              </div>
                              {isForeignTx && (
                                <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                  ≈ {maskMoney(baseEquiv, state.currency)}
                                </div>
                              )}
                            </div>

                            {/* Compact Mobile Overflow Action Trigger (keeps rows single-line & clean) */}
                            <div
                              data-tx-row-menu
                              className="relative flex items-center gap-1 sm:hidden"
                            >
                              {tx.receiptDataUrl && (
                                <button
                                  type="button"
                                  onClick={() => setViewingReceiptTx(tx)}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50/80 text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300"
                                  aria-label="Ver recibo adjunto"
                                >
                                  <ImageIcon className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenRowMenuId(rowMenuOpen ? null : tx.id)
                                }
                                aria-label="Acciones del movimiento"
                                aria-expanded={rowMenuOpen}
                                className="inline-flex h-11 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                              >
                                <MoreVertical className="h-4 w-4" />
                              </button>

                              {rowMenuOpen && (
                                <div className="absolute right-0 top-11 z-30 w-44 rounded-2xl border border-white/70 bg-white/95 p-1.5 shadow-[0_14px_34px_rgba(15,23,42,0.18)] backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-[#0E1525]/95 dark:shadow-[0_14px_36px_rgba(0,0,0,0.65)]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      onEditTransaction(tx);
                                    }}
                                    className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-700 hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
                                  >
                                    <Pencil className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                                    <span>Editar</span>
                                  </button>
                                  {onDuplicateTransaction && !isTransfer && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        onDuplicateTransaction(tx);
                                      }}
                                      className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-700 hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
                                    >
                                      <Copy className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                                      <span>Duplicar</span>
                                    </button>
                                  )}
                                  {tx.receiptDataUrl && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        setViewingReceiptTx(tx);
                                      }}
                                      className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-700 hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
                                    >
                                      <ImageIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                                      <span>Ver recibo</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      onDeleteTransaction(tx.id);
                                    }}
                                    className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/35"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                    <span>Eliminar</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Desktop inline action icons */}
                            <div className="hidden items-center gap-1 sm:flex">
                              {tx.receiptDataUrl && (
                                <button
                                  type="button"
                                  onClick={() => setViewingReceiptTx(tx)}
                                  className="inline-flex h-10 items-center gap-1 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300"
                                  title="Ver recibo adjunto"
                                >
                                  <ImageIcon className="h-3.5 w-3.5" />
                                  <span>Recibo</span>
                                </button>
                              )}
                              {onDuplicateTransaction && !isTransfer && (
                                <button
                                  type="button"
                                  onClick={() => onDuplicateTransaction(tx)}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
                                  title="Duplicar movimiento"
                                  aria-label="Duplicar movimiento"
                                >
                                  <Copy className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onEditTransaction(tx)}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
                                title="Editar movimiento"
                                aria-label="Editar movimiento"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteTransaction(tx.id)}
                                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
                                title="Eliminar movimiento"
                                aria-label="Eliminar movimiento"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Notes / Clean Unboxed Tag Metadata (only renders when metadata exists) */}
                        {hasNotesOrTags && (
                          <div className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-500 sm:pl-14 dark:border-slate-800/80 dark:text-slate-400">
                            {tx.notes && (
                              <span className="mr-2 font-medium text-slate-600 dark:text-slate-300">
                                {tx.notes}
                              </span>
                            )}
                            {tx.tags && tx.tags.length > 0 && (
                              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                {tx.tags.map((t) => `#${t}`).join(' · ')}
                              </span>
                            )}
                            {tx.receiptDataUrl && !tx.notes && !(tx.tags && tx.tags.length > 0) && (
                              <span className="text-slate-500 dark:text-slate-400">
                                Comprobante fotográfico guardado
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {viewingReceiptTx && viewingReceiptTx.receiptDataUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-[2px]"
          onClick={() => setViewingReceiptTx(null)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#0E1525]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                  {viewingReceiptTx.description}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatDateShort(viewingReceiptTx.date)} · {viewingReceiptTx.category}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingReceiptTx(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Cerrar visor"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[65vh] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-[#151F34]">
              <img
                src={viewingReceiptTx.receiptDataUrl}
                alt={`Comprobante de ${viewingReceiptTx.description}`}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[62vh] w-auto object-contain"
              />
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <a
                href={viewingReceiptTx.receiptDataUrl}
                download={`recibo-${viewingReceiptTx.date}-${viewingReceiptTx.id}.jpg`}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="h-4 w-4" />
                <span>Descargar foto</span>
              </a>
              <button
                type="button"
                onClick={() => setViewingReceiptTx(null)}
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
