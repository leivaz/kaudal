import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CreditCard,
  Landmark,
  PiggyBank,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import {
  ActiveView,
  FinancialAccount,
  FinanceState,
  Loan,
  Subscription,
  Transaction,
} from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import {
  formatDateShort,
  getAccountCurrency,
  getLoanCurrency,
  getLoanMetrics,
  getTransactionCurrency,
} from '../utils/financeMath';

interface GlobalSearchModalProps {
  state: FinanceState;
  todayISO: string;
  onClose: () => void;
  onNavigate: (view: ActiveView, subOption?: string) => void;
  onSelectTransaction: (tx: Transaction) => void;
  onSelectLoan: (loan: Loan) => void;
  onSelectSubscription: (sub: Subscription) => void;
  onSelectAccount: (acc: FinancialAccount) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  state,
  todayISO,
  onClose,
  onNavigate,
  onSelectTransaction,
  onSelectLoan,
  onSelectSubscription,
  onSelectAccount,
}) => {
  const { maskMoney } = usePrivacy();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const cleanQ = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (!cleanQ) {
      return {
        transactions: state.transactions
          .slice()
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 4),
        loans: state.loans.slice(0, 3),
        subscriptions: state.subscriptions.slice(0, 3),
        accounts: state.accounts.slice(0, 3),
        goals: (state.goals ?? []).slice(0, 2),
      };
    }

    const qNoHash = cleanQ.startsWith('#') ? cleanQ.slice(1) : cleanQ;

    const transactions = state.transactions
      .filter(
        (tx) =>
          tx.description.toLowerCase().includes(cleanQ) ||
          tx.category.toLowerCase().includes(cleanQ) ||
          (tx.notes ?? '').toLowerCase().includes(cleanQ) ||
          (tx.tags ?? []).some((t) => t.toLowerCase().includes(qNoHash))
      )
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8);

    const loans = state.loans
      .filter(
        (l) =>
          l.title.toLowerCase().includes(cleanQ) ||
          l.counterparty.toLowerCase().includes(cleanQ) ||
          (l.notes ?? '').toLowerCase().includes(cleanQ) ||
          (l.tags ?? []).some((t) => t.toLowerCase().includes(qNoHash))
      )
      .slice(0, 5);

    const subscriptions = state.subscriptions
      .filter(
        (s) =>
          s.name.toLowerCase().includes(cleanQ) ||
          s.category.toLowerCase().includes(cleanQ)
      )
      .slice(0, 4);

    const accounts = state.accounts
      .filter(
        (a) =>
          a.name.toLowerCase().includes(cleanQ) ||
          (a.institution ?? '').toLowerCase().includes(cleanQ) ||
          (a.currency ?? state.currency).toLowerCase().includes(cleanQ)
      )
      .slice(0, 4);

    const goals = (state.goals ?? [])
      .filter((g) => g.name.toLowerCase().includes(cleanQ))
      .slice(0, 3);

    return { transactions, loans, subscriptions, accounts, goals };
  }, [cleanQ, state]);

  const totalHits =
    results.transactions.length +
    results.loans.length +
    results.subscriptions.length +
    results.accounts.length +
    results.goals.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-3 pt-12 backdrop-blur-[2px] sm:p-6 sm:pt-20"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0E1525]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <Search className="h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar movimientos, préstamos, personas, #etiquetas o cuentas..."
            className="h-10 flex-1 bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none sm:text-base dark:text-white"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              Limpiar
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar búsqueda"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {totalHits === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No se encontraron coincidencias para &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <>
              {results.transactions.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between px-1 text-xs font-bold text-slate-500 dark:text-slate-400">
                    <span>{cleanQ ? 'Movimientos' : 'Movimientos recientes'}</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate('transactions');
                      }}
                      className="text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Ver todos
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
                    {results.transactions.map((tx) => {
                      const curr = getTransactionCurrency(
                        tx,
                        state.accounts,
                        state.currency
                      );
                      return (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectTransaction(tx);
                          }}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#151F34]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <ArrowLeftRight className="h-4 w-4 shrink-0 text-slate-400" />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                {tx.description}
                              </div>
                              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {tx.category} · {formatDateShort(tx.date)}
                                {tx.tags && tx.tags.length > 0
                                  ? ` · ${tx.tags.map((t) => `#${t}`).join(' ')}`
                                  : ''}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-sm font-bold tabular-nums ${
                              tx.type === 'income'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {tx.type === 'income' ? '+' : '-'}
                            {maskMoney(tx.amount, curr)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.loans.length > 0 && (
                <div>
                  <div className="mb-2 px-1 text-xs font-bold text-slate-500 dark:text-slate-400">
                    Préstamos y Cobros
                  </div>
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
                    {results.loans.map((loan) => {
                      const curr = getLoanCurrency(loan, state.currency);
                      const m = getLoanMetrics(loan, todayISO);
                      return (
                        <button
                          key={loan.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectLoan(loan);
                          }}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#151F34]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <Landmark className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                {loan.title}
                              </div>
                              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {loan.counterparty} ·{' '}
                                {loan.direction === 'granted'
                                  ? 'Por cobrar'
                                  : 'Por pagar'}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                            {maskMoney(m.remainingTotalWithInterest, curr)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.accounts.length > 0 && (
                <div>
                  <div className="mb-2 px-1 text-xs font-bold text-slate-500 dark:text-slate-400">
                    Cuentas y Efectivo
                  </div>
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
                    {results.accounts.map((acc) => {
                      const curr = getAccountCurrency(acc, state.currency);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectAccount(acc);
                          }}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#151F34]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <Wallet
                              className="h-4 w-4 shrink-0"
                              style={{ color: acc.accentColor }}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                {acc.name}
                              </div>
                              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {curr}
                                {acc.institution ? ` · ${acc.institution}` : ''}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                            {maskMoney(acc.balance, curr)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {results.subscriptions.length > 0 && (
                <div>
                  <div className="mb-2 px-1 text-xs font-bold text-slate-500 dark:text-slate-400">
                    Suscripciones
                  </div>
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
                    {results.subscriptions.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectSubscription(sub);
                        }}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#151F34]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <CreditCard className="h-4 w-4 shrink-0 text-slate-400" />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {sub.name}
                            </div>
                            <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {sub.category} · Próx. {formatDateShort(sub.nextBillingDate)}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                          {maskMoney(sub.amount, state.currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.goals.length > 0 && (
                <div>
                  <div className="mb-2 px-1 text-xs font-bold text-slate-500 dark:text-slate-400">
                    Metas de ahorro
                  </div>
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
                    {results.goals.map((goal) => (
                      <button
                        key={goal.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate('accounts');
                        }}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#151F34]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <PiggyBank className="h-4 w-4 shrink-0 text-emerald-500" />
                          <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {goal.name}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {maskMoney(goal.currentAmount, state.currency)} /{' '}
                          {maskMoney(goal.targetAmount, state.currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
