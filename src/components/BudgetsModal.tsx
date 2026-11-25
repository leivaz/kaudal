import React, { useMemo, useState } from 'react';
import { Check, Gauge, Trash2, X } from 'lucide-react';
import {
  CategoryBudget,
  CurrencyCode,
  CustomCategory,
  ExchangeRates,
  FinancialAccount,
  Transaction,
  TransactionCategory,
} from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import { getCategoryVisual, getExpenseCategories } from '../utils/categoryVisuals';
import { getTodayISO, getTxAmountInBase, roundMoney } from '../utils/financeMath';

interface BudgetsModalProps {
  currency: CurrencyCode;
  budgets: CategoryBudget[];
  transactions: Transaction[];
  accounts: FinancialAccount[];
  exchangeRates?: ExchangeRates;
  customCategories?: CustomCategory[];
  onSaveBudget: (
    category: TransactionCategory,
    monthlyLimit: number
  ) => Promise<void> | void;
  onDeleteBudget: (category: TransactionCategory) => Promise<void> | void;
  onClose: () => void;
}

export const BudgetsModal: React.FC<BudgetsModalProps> = ({
  currency,
  budgets,
  transactions,
  accounts,
  exchangeRates,
  customCategories,
  onSaveBudget,
  onDeleteBudget,
  onClose,
}) => {
  const { maskMoney } = usePrivacy();
  const currentMonth = getTodayISO().slice(0, 7);

  const categories = useMemo(() => {
    const base = getExpenseCategories(customCategories);
    const existing = budgets.map((b) => b.category);
    return Array.from(new Set([...base, ...existing]));
  }, [customCategories, budgets]);

  const budgetByCategory = useMemo(() => {
    const map = new Map<string, CategoryBudget>();
    for (const b of budgets) {
      map.set(b.category.trim().toLowerCase(), b);
    }
    return map;
  }, [budgets]);

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.isTransfer || tx.type !== 'expense') continue;
      if (!tx.date.startsWith(currentMonth)) continue;
      const key = tx.category.trim().toLowerCase();
      const amt = getTxAmountInBase(tx, accounts, currency, exchangeRates);
      map.set(key, roundMoney((map.get(key) ?? 0) + amt));
    }
    return map;
  }, [transactions, currentMonth, accounts, currency, exchangeRates]);

  const [draftLimits, setDraftLimits] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const b of budgets) {
      if (b.monthlyLimit > 0) {
        initial[b.category] = String(b.monthlyLimit);
      }
    }
    return initial;
  });
  const [busyCategory, setBusyCategory] = useState<string | null>(null);
  const [justSavedCategory, setJustSavedCategory] = useState<string | null>(null);

  const summary = useMemo(() => {
    let totalBudgeted = 0;
    let totalSpentInBudgeted = 0;
    let activeCount = 0;
    for (const b of budgets) {
      if (b.monthlyLimit > 0) {
        activeCount++;
        totalBudgeted += b.monthlyLimit;
        totalSpentInBudgeted +=
          spentByCategory.get(b.category.trim().toLowerCase()) ?? 0;
      }
    }
    const pct =
      totalBudgeted > 0
        ? Math.round((totalSpentInBudgeted / totalBudgeted) * 100)
        : 0;
    return {
      activeCount,
      totalBudgeted: roundMoney(totalBudgeted),
      totalSpentInBudgeted: roundMoney(totalSpentInBudgeted),
      pct,
    };
  }, [budgets, spentByCategory]);

  const handleSave = async (category: string) => {
    const raw = (draftLimits[category] ?? '').trim();
    const parsed = parseFloat(raw);
    if (!raw || !Number.isFinite(parsed) || parsed <= 0) {
      setBusyCategory(category);
      try {
        await onDeleteBudget(category);
        setDraftLimits((prev) => {
          const next = { ...prev };
          delete next[category];
          return next;
        });
      } finally {
        setBusyCategory(null);
      }
      return;
    }

    setBusyCategory(category);
    try {
      await onSaveBudget(category, roundMoney(parsed));
      setJustSavedCategory(category);
      window.setTimeout(() => {
        setJustSavedCategory((curr) => (curr === category ? null : curr));
      }, 1800);
    } finally {
      setBusyCategory(null);
    }
  };

  const handleRemove = async (category: string) => {
    setBusyCategory(category);
    try {
      await onDeleteBudget(category);
      setDraftLimits((prev) => {
        const next = { ...prev };
        delete next[category];
        return next;
      });
    } finally {
      setBusyCategory(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Gauge className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                Presupuestos por Categoría
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Define límites mensuales en {currency} y recibe alertas al registrar gastos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Monthly Overview Card */}
        <div className="mt-4 rounded-2xl border border-indigo-200/70 bg-indigo-50/60 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/25">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                Resumen del mes ({currentMonth}) · {summary.activeCount} categoría
                {summary.activeCount === 1 ? '' : 's'} con límite
              </div>
              <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {maskMoney(summary.totalSpentInBudgeted, currency)}{' '}
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  de {maskMoney(summary.totalBudgeted, currency)} presupuestado
                </span>
              </div>
            </div>
            {summary.totalBudgeted > 0 && (
              <span
                className={`rounded-xl px-2.5 py-1 font-mono text-xs font-bold ${
                  summary.pct >= 100
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                    : summary.pct >= 80
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                }`}
              >
                {summary.pct}% usado
              </span>
            )}
          </div>
          {summary.totalBudgeted > 0 && (
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/80 dark:bg-[#0E1525]">
              <div
                className={`h-full rounded-full transition-all ${
                  summary.pct >= 100
                    ? 'bg-rose-500'
                    : summary.pct >= 80
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, summary.pct)}%` }}
              />
            </div>
          )}
        </div>

        {/* Category Budget List */}
        <div className="mt-4 space-y-2.5">
          {categories.map((cat, idx) => {
            const key = cat.trim().toLowerCase();
            const visual = getCategoryVisual(cat, idx, customCategories);
            const Icon = visual.icon;
            const existing = budgetByCategory.get(key);
            const spent = spentByCategory.get(key) ?? 0;
            const limitValue = existing?.monthlyLimit ?? 0;
            const pct =
              limitValue > 0 ? Math.round((spent / limitValue) * 100) : 0;
            const remaining = roundMoney(limitValue - spent);
            const draftVal = draftLimits[cat] ?? '';
            const isBusy = busyCategory === cat;
            const isSaved = justSavedCategory === cat;
            const parsedDraft = parseFloat(draftVal);
            const isDirty =
              (Number.isFinite(parsedDraft) ? roundMoney(parsedDraft) : 0) !==
              roundMoney(limitValue);

            return (
              <div
                key={cat}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                      style={{ backgroundColor: visual.color }}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                        {cat}
                      </div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        Gastado este mes: {maskMoney(spent, currency)}
                        {limitValue > 0 && (
                          <span
                            className={`ml-2 font-bold ${
                              remaining < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : pct >= 80
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {remaining < 0
                              ? `Excedido +${maskMoney(Math.abs(remaining), currency)}`
                              : `Quedan ${maskMoney(remaining, currency)}`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex w-full items-center gap-2 sm:w-auto">
                    <div className="relative flex-1 sm:w-32">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={draftVal}
                        onChange={(e) =>
                          setDraftLimits((prev) => ({
                            ...prev,
                            [cat]: e.target.value,
                          }))
                        }
                        placeholder="Sin límite"
                        aria-label={`Límite mensual para ${cat}`}
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isBusy || (!isDirty && !isSaved)}
                      onClick={() => void handleSave(cat)}
                      className={`inline-flex h-10 items-center gap-1 rounded-xl px-3.5 text-xs font-bold transition-colors disabled:opacity-45 ${
                        isSaved
                          ? 'bg-emerald-600 text-white'
                          : 'bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-indigo-500'
                      }`}
                    >
                      {isSaved ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Listo</span>
                        </>
                      ) : (
                        <span>Guardar</span>
                      )}
                    </button>
                    {limitValue > 0 && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRemove(cat)}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:bg-[#0E1525] dark:hover:text-rose-400"
                        title="Quitar presupuesto"
                        aria-label={`Quitar presupuesto de ${cat}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {limitValue > 0 && (
                  <div className="mt-2.5 flex items-center gap-2.5">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/80 dark:bg-[#0E1525]">
                      <div
                        className={`h-full rounded-full transition-all ${
                          pct >= 100
                            ? 'bg-rose-500'
                            : pct >= 80
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-[11px] font-bold tabular-nums text-slate-600 dark:text-slate-300">
                      {pct}%
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl bg-slate-900 px-5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
