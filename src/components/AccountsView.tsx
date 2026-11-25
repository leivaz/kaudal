import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  BarChart3,
  Eye,
  EyeOff,
  Landmark,
  ListFilter,
  Pencil,
  PiggyBank,
  Plus,
  Settings2,
  SlidersHorizontal,
  Target,
  Wallet,
} from 'lucide-react';
import {
  FinancialAccount,
  FinanceState,
  SavingsGoal,
} from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import {
  convertCurrency,
  formatDateShort,
  getAccountBalanceInBase,
  getAccountCurrency,
  getMonthlyEquivalent,
  getTodayISO,
  getTransactionCurrency,
  roundMoney,
} from '../utils/financeMath';
import {
  AccountsDistributionChart,
  RadialGaugeChart,
} from './Charts';

interface AccountsViewProps {
  state: FinanceState;
  onOpenNewAccount: () => void;
  onEditAccount: (acc: FinancialAccount) => void;
  onOpenTransfer: () => void;
  onOpenExchangeRates?: () => void;
  onOpenReconcileAccount: (acc: FinancialAccount) => void;
  onViewAccountMovements?: (accountId: string) => void;
  onOpenNewGoal: () => void;
  onEditGoal: (goal: SavingsGoal) => void;
  onDepositGoal: (
    goal: SavingsGoal,
    amount: number,
    deductFromAccount: boolean
  ) => void;
}

const TYPE_LABELS = {
  bank: 'Banco',
  savings: 'Ahorros',
  cash: 'Efectivo',
  wallet: 'Billetera',
};

export const AccountsView: React.FC<AccountsViewProps> = ({
  state,
  onOpenNewAccount,
  onEditAccount,
  onOpenTransfer,
  onOpenExchangeRates,
  onOpenReconcileAccount,
  onViewAccountMovements,
  onOpenNewGoal,
  onEditGoal,
  onDepositGoal,
}) => {
  const { maskMoney } = usePrivacy();
  const todayISO = getTodayISO();
  const currentMonth = todayISO.slice(0, 7);
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);
  const [goalCustomAmount, setGoalCustomAmount] = useState<Record<string, string>>(
    {}
  );
  const [deductGoalFromAcc, setDeductGoalFromAcc] = useState(true);

  const totalBalance = useMemo(
    () =>
      state.accounts.reduce(
        (s, a) => s + getAccountBalanceInBase(a, state.currency, state.exchangeRates),
        0
      ),
    [state.accounts, state.currency, state.exchangeRates]
  );

  const txByAccount = useMemo(() => {
    const map = new Map<string, typeof state.transactions>();
    for (const tx of state.transactions) {
      if (!tx.accountId) continue;
      const list = map.get(tx.accountId) ?? [];
      list.push(tx);
      map.set(tx.accountId, list);
    }
    return map;
  }, [state.transactions]);

  const monthlyFlowByAccount = useMemo(() => {
    const map = new Map<string, { inflows: number; outflows: number; count: number }>();
    for (const acc of state.accounts) {
      const accCurr = getAccountCurrency(acc, state.currency);
      let inflows = 0;
      let outflows = 0;
      let count = 0;
      for (const tx of state.transactions) {
        if (tx.accountId !== acc.id || !tx.date.startsWith(currentMonth)) continue;
        const txCurr = getTransactionCurrency(tx, state.accounts, state.currency);
        const amt =
          txCurr === accCurr
            ? tx.amount
            : convertCurrency(tx.amount, txCurr, accCurr, state.exchangeRates);
        if (tx.type === 'income') inflows += amt;
        else outflows += amt;
        count++;
      }
      map.set(acc.id, {
        inflows: roundMoney(inflows),
        outflows: roundMoney(outflows),
        count,
      });
    }
    return map;
  }, [state.accounts, state.transactions, state.currency, state.exchangeRates, currentMonth]);

  const distributionItems = useMemo(() => {
    const subLoadByAccount = new Map<string, number>();
    for (const sub of state.subscriptions ?? []) {
      if (sub.status !== 'active') continue;
      const eq = getMonthlyEquivalent(sub.amount, sub.cycle);
      subLoadByAccount.set(
        sub.accountId,
        (subLoadByAccount.get(sub.accountId) ?? 0) + eq
      );
    }
    return state.accounts.map((acc) => ({
      id: acc.id,
      name: acc.name,
      balance: getAccountBalanceInBase(acc, state.currency, state.exchangeRates),
      color: acc.accentColor,
      monthlySubs: subLoadByAccount.get(acc.id) ?? 0,
    }));
  }, [state.accounts, state.subscriptions, state.currency, state.exchangeRates]);

  const goals = state.goals ?? [];
  const totalSavedInGoals = useMemo(
    () => goals.reduce((s, g) => s + g.currentAmount, 0),
    [goals]
  );

  return (
    <div className="space-y-6">
      {/* Header Summary + Actions */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-[#0B1021] via-[#131D3B] to-[#1E1B4B] p-6 text-white shadow-md shadow-indigo-950/15">
        <div>
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-200">
            <Wallet className="h-4 w-4 text-emerald-400" />
            <span>Consolidado en Cuentas y Efectivo ({state.currency})</span>
          </span>
          <div className="mt-1.5 font-display text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
            {maskMoney(totalBalance, state.currency)}
          </div>
          {goals.length > 0 && (
            <div className="mt-1.5 text-xs font-medium text-indigo-200">
              {goals.length} meta{goals.length > 1 ? 's' : ''} de ahorro ·{' '}
              {maskMoney(totalSavedInGoals, state.currency)} apartado
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenExchangeRates && (
            <button
              type="button"
              onClick={onOpenExchangeRates}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 text-xs font-semibold text-white backdrop-blur transition-colors hover:bg-white/20 whitespace-nowrap"
            >
              <ArrowRightLeft className="h-4 w-4" />
              <span>Tasas</span>
            </button>
          )}
          {state.accounts.length >= 2 && (
            <button
              type="button"
              onClick={onOpenTransfer}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 text-xs font-semibold text-white backdrop-blur transition-colors hover:bg-white/20 whitespace-nowrap"
            >
              <ArrowRightLeft className="h-4 w-4" />
              <span>Transferir</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNewAccount}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-500 px-5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-indigo-400 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Nueva Cuenta / Efectivo</span>
          </button>
        </div>
      </section>

      {/* Distribución por Cuentas + Carga de Suscripciones */}
      {state.accounts.length > 0 && (
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <BarChart3 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                Distribución por Cuentas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Peso porcentual de cada cuenta y cobertura frente a débitos mensuales.
              </p>
            </div>
          </div>
          <AccountsDistributionChart
            items={distributionItems}
            currency={state.currency}
          />
        </section>
      )}

      {/* Metas de Ahorro (Apartados / Objetivos) */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Target className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                Metas de Ahorro ({goals.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Apartados por objetivo para reservas, compras o inversión.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenNewGoal}
            className="inline-flex h-11 items-center gap-2 rounded-2xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            <span>Nueva Meta</span>
          </button>
        </div>

        {goals.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 py-10 text-center dark:border-slate-800">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Aún no tienes metas de ahorro creadas.
            </p>
            <button
              type="button"
              onClick={onOpenNewGoal}
              className="mt-3 inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>Crear primera meta</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={deductGoalFromAcc}
                onChange={(e) => setDeductGoalFromAcc(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <span>
                Al abonar a una meta vinculada, descontar automáticamente del saldo disponible de esa cuenta
              </span>
            </label>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {goals.map((goal) => {
                const pct =
                  goal.targetAmount > 0
                    ? Math.min(100, (goal.currentAmount / goal.targetAmount) * 100)
                    : 100;
                const linkedAcc = goal.accountId
                  ? state.accounts.find((a) => a.id === goal.accountId)
                  : undefined;
                const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
                const customVal = goalCustomAmount[goal.id] ?? '';

                return (
                  <div
                    key={goal.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
                          {goal.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {linkedAcc ? `Cuenta: ${linkedAcc.name}` : 'Apartado independiente'}
                          {goal.targetDate ? ` · Meta ${formatDateShort(goal.targetDate)}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onEditGoal(goal)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-indigo-600 dark:border-slate-700 dark:bg-[#0E1525]"
                        aria-label="Editar meta"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="my-3 flex flex-wrap items-center gap-4">
                      <div className="shrink-0">
                        <RadialGaugeChart
                          percent={pct}
                          label="Completado"
                          valueLabel={`${Math.round(pct)}%`}
                          strokeColor={goal.color}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5 font-mono text-xs tabular-nums">
                        <div>
                          <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                            Ahorrado
                          </div>
                          <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                            {maskMoney(goal.currentAmount, state.currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                            Objetivo / Falta
                          </div>
                          <div className="font-bold text-slate-900 dark:text-white">
                            {maskMoney(goal.targetAmount, state.currency)} ·{' '}
                            <span className="text-slate-500 dark:text-slate-400">
                              faltan {maskMoney(remaining, state.currency)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                      {[50, 100].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() =>
                            onDepositGoal(goal, amt, deductGoalFromAcc)
                          }
                          className="h-10 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs font-bold text-emerald-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-[#0E1525] dark:text-emerald-400"
                        >
                          +{maskMoney(amt, state.currency)}
                        </button>
                      ))}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const num = parseFloat(customVal);
                          if (!Number.isFinite(num) || num <= 0) return;
                          onDepositGoal(goal, num, deductGoalFromAcc);
                          setGoalCustomAmount((prev) => ({
                            ...prev,
                            [goal.id]: '',
                          }));
                        }}
                        className="flex flex-1 items-center gap-1.5"
                      >
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={customVal}
                          onChange={(e) =>
                            setGoalCustomAmount((prev) => ({
                              ...prev,
                              [goal.id]: e.target.value,
                            }))
                          }
                          placeholder="Otro monto"
                          className="h-10 min-w-[90px] flex-1 rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                        />
                        <button
                          type="submit"
                          className="h-10 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700 dark:bg-indigo-500"
                        >
                          Abonar
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {state.accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center dark:border-slate-800 dark:bg-[#0E1525]">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No tienes cuentas bancarias o efectivo registrados.
          </p>
          <button
            type="button"
            onClick={onOpenNewAccount}
            className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            <span>Agregar Cuenta o Efectivo</span>
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2">
          {state.accounts.map((acc) => {
            const initial = acc.initialBalance ?? acc.balance;
            const monthFlow = monthlyFlowByAccount.get(acc.id) ?? {
              inflows: 0,
              outflows: 0,
              count: 0,
            };
            const monthNet = roundMoney(monthFlow.inflows - monthFlow.outflows);
            const accountTxs = (txByAccount.get(acc.id) ?? []).slice(0, 5);
            const showDetail = detailAccountId === acc.id;
            const TypeIcon =
              acc.type === 'cash'
                ? Wallet
                : acc.type === 'savings'
                ? PiggyBank
                : Landmark;

            const accCurrency = getAccountCurrency(acc, state.currency);
            const isForeignCurrency = accCurrency !== state.currency;
            const baseEquiv = isForeignCurrency
              ? convertCurrency(
                  acc.balance,
                  accCurrency,
                  state.currency,
                  state.exchangeRates
                )
              : acc.balance;

            return (
              <div
                key={acc.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 dark:border-slate-800/80 dark:bg-[#0E1525]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                        style={{ backgroundColor: acc.accentColor }}
                      >
                        <TypeIcon className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                          {acc.name}
                        </h3>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {TYPE_LABELS[acc.type]} · {accCurrency}
                          {acc.institution ? ` · ${acc.institution}` : ''}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-xs font-semibold ${
                        acc.active !== false
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {acc.active !== false ? 'Activa' : 'Inactiva'}
                    </span>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-baseline justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>Saldo disponible ({accCurrency})</span>
                      <span className="font-mono text-[11px] tabular-nums">
                        Inicial {maskMoney(initial, accCurrency)}
                      </span>
                    </div>
                    <div className="mt-1 font-display text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                      {maskMoney(acc.balance, accCurrency)}
                    </div>
                    {isForeignCurrency && (
                      <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                        ≈ {maskMoney(baseEquiv, state.currency)} ({state.currency})
                      </div>
                    )}
                  </div>

                  {/* Current Month Cashflow for this Account */}
                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50/90 p-3 dark:bg-[#151F34]">
                    <div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Entró mes
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-600 sm:text-sm dark:text-emerald-400">
                        +{maskMoney(monthFlow.inflows, accCurrency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Salió mes
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-rose-600 sm:text-sm dark:text-rose-400">
                        -{maskMoney(monthFlow.outflows, accCurrency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Neto mes
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-xs font-bold tabular-nums sm:text-sm ${
                          monthNet >= 0
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {monthNet >= 0 ? '+' : ''}
                        {maskMoney(monthNet, accCurrency)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Cleaner Action Hierarchy: Primary CTA + Navigation, Secondary Compact Utilities */}
                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenReconcileAccount(acc)}
                      className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                    >
                      <SlidersHorizontal className="h-4 w-4" />
                      <span>Cuadrar saldo</span>
                    </button>
                    {onViewAccountMovements ? (
                      <button
                        type="button"
                        onClick={() => onViewAccountMovements(acc.id)}
                        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300"
                      >
                        <ListFilter className="h-4 w-4" />
                        <span>Ver movimientos</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setDetailAccountId(showDetail ? null : acc.id)
                        }
                        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-indigo-500 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
                      >
                        {showDetail ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                        <span>{showDetail ? 'Ocultar' : 'Ver detalle'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onViewAccountMovements && (
                      <button
                        type="button"
                        onClick={() =>
                          setDetailAccountId(showDetail ? null : acc.id)
                        }
                        className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-400 dark:border-slate-800 dark:bg-[#151F34] dark:text-slate-300"
                      >
                        {showDetail ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        <span>{showDetail ? 'Ocultar vista' : 'Vista rápida'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditAccount(acc)}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-400 dark:border-slate-800 dark:bg-[#151F34] dark:text-slate-300"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>
                    {state.accounts.length >= 2 && (
                      <button
                        type="button"
                        onClick={onOpenTransfer}
                        className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-400 dark:border-slate-800 dark:bg-[#151F34] dark:text-slate-300"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        <span>Transferir</span>
                      </button>
                    )}
                  </div>
                </div>

                {showDetail && (
                  <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Últimos movimientos vinculados
                    </div>
                    {accountTxs.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Sin movimientos registrados directamente en esta cuenta.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {accountTxs.map((tx) => {
                          const txCurr = getTransactionCurrency(
                            tx,
                            state.accounts,
                            accCurrency
                          );
                          return (
                            <div
                              key={tx.id}
                              className="flex items-center justify-between py-2 text-xs"
                            >
                              <div className="min-w-0 pr-2">
                                <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                                  {tx.description}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {formatDateShort(tx.date)} · {tx.category}
                                  {tx.isTransfer ? ' · Transferencia' : ''}
                                </div>
                              </div>
                              <span
                                className={`shrink-0 font-mono font-semibold tabular-nums ${
                                  tx.isTransfer
                                    ? 'text-indigo-600 dark:text-indigo-400'
                                    : tx.type === 'income'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {tx.type === 'income' ? '+' : '-'}
                                {maskMoney(tx.amount, txCurr)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
};
