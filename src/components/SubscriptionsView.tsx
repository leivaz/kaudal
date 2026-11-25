import React, { useMemo, useState } from 'react';
import {
  CreditCard,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Search,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  FinanceState,
  Subscription,
  SubscriptionStatus,
} from '../types/finance';
import {
  convertCurrency,
  diffDays,
  formatDateShort,
  getAccountCurrency,
  getMonthlyEquivalent,
  getTodayISO,
} from '../utils/financeMath';
import { usePrivacy } from '../context/PrivacyContext';
import { CategoryDonutChart } from './Charts';

interface SubscriptionsViewProps {
  state: FinanceState;
  onOpenNewSubscription: () => void;
  onEditSubscription: (sub: Subscription) => void;
  onDebitNow: (sub: Subscription) => void;
  onChangeAccount: (sub: Subscription, nextAccountId: string) => void;
  onToggleAutoDebit: (sub: Subscription) => void;
  onChangeStatus: (sub: Subscription, nextStatus: SubscriptionStatus) => void;
  onDeleteSubscription: (subId: string) => void;
}

const SUB_COLORS = [
  '#4F46E5',
  '#10B981',
  '#0EA5E9',
  '#F59E0B',
  '#F43F5E',
  '#64748B',
];

const CYCLE_LABEL = {
  monthly: 'Mensual',
  yearly: 'Anual',
  weekly: 'Semanal',
};

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  active: 'Activa',
  paused: 'Pausada',
  cancelled: 'Cancelada',
};

export const SubscriptionsView: React.FC<SubscriptionsViewProps> = ({
  state,
  onOpenNewSubscription,
  onEditSubscription,
  onDebitNow,
  onChangeAccount,
  onToggleAutoDebit,
  onChangeStatus,
  onDeleteSubscription,
}) => {
  const todayISO = getTodayISO();
  const { maskMoney } = usePrivacy();
  const [filter, setFilter] = useState<'all' | 'active' | 'auto' | 'paused'>('all');
  const [search, setSearch] = useState('');

  const subscriptions = state.subscriptions ?? [];

  const accountMap = useMemo(() => {
    const m = new Map(state.accounts.map((a) => [a.id, a]));
    return m;
  }, [state.accounts]);

  const metrics = useMemo(() => {
    const activeSubs = subscriptions.filter((s) => s.status === 'active');
    const monthlyTotal = activeSubs.reduce(
      (sum, s) => sum + getMonthlyEquivalent(s.amount, s.cycle),
      0
    );
    const annualTotal = monthlyTotal * 12;
    const dueNext7 = activeSubs
      .filter((s) => diffDays(todayISO, s.nextBillingDate) <= 7)
      .reduce((sum, s) => sum + s.amount, 0);
    const autoCount = activeSubs.filter((s) => s.autoDebit).length;

    return {
      activeCount: activeSubs.length,
      monthlyTotal,
      annualTotal,
      dueNext7,
      autoCount,
    };
  }, [subscriptions, todayISO]);

  const accountLoad = useMemo(() => {
    const map = new Map<string, { monthlyLoad: number; count: number }>();
    for (const sub of subscriptions) {
      if (sub.status !== 'active') continue;
      const cur = map.get(sub.accountId) ?? { monthlyLoad: 0, count: 0 };
      cur.monthlyLoad += getMonthlyEquivalent(sub.amount, sub.cycle);
      cur.count += 1;
      map.set(sub.accountId, cur);
    }

    return state.accounts.map((acc) => {
      const info = map.get(acc.id) ?? { monthlyLoad: 0, count: 0 };
      const accCurrency = getAccountCurrency(acc, state.currency);
      const monthlyLoadInAcc = convertCurrency(
        info.monthlyLoad,
        state.currency,
        accCurrency,
        state.exchangeRates
      );
      const coverageRatio =
        acc.balance > 0 ? Math.min(100, (monthlyLoadInAcc / acc.balance) * 100) : 100;
      return {
        account: acc,
        accCurrency,
        monthlyLoad: info.monthlyLoad,
        monthlyLoadInAcc,
        count: info.count,
        coverageRatio,
        insufficient: monthlyLoadInAcc > acc.balance,
      };
    });
  }, [subscriptions, state.accounts, state.currency, state.exchangeRates]);

  const chartSlices = useMemo(() => {
    const catTotals = new Map<string, number>();
    for (const sub of subscriptions) {
      if (sub.status !== 'active') continue;
      const eq = getMonthlyEquivalent(sub.amount, sub.cycle);
      catTotals.set(sub.category, (catTotals.get(sub.category) ?? 0) + eq);
    }
    return Array.from(catTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value], i) => ({
        label,
        value,
        color: SUB_COLORS[i % SUB_COLORS.length],
      }));
  }, [subscriptions]);

  const filteredSubs = useMemo(() => {
    return subscriptions
      .filter((s) => {
        if (filter === 'active' && s.status !== 'active') return false;
        if (filter === 'paused' && s.status === 'active') return false;
        if (filter === 'auto' && (!s.autoDebit || s.status !== 'active'))
          return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            s.name.toLowerCase().includes(q) ||
            s.provider.toLowerCase().includes(q) ||
            s.category.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.nextBillingDate.localeCompare(b.nextBillingDate));
  }, [subscriptions, filter, search]);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Compromiso mensual
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {maskMoney(metrics.monthlyTotal, state.currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {metrics.activeCount} suscripciones activas
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Proyección anual
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {maskMoney(metrics.annualTotal, state.currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Gasto recurrente en 12 meses
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Cobros próximos (7 días)
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {maskMoney(metrics.dueNext7, state.currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            A debitarse esta semana
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Débito automático
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
            {metrics.autoCount} / {metrics.activeCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Vinculadas a cuentas
          </div>
        </div>
      </section>

      {/* Account Debit Distribution + Donut Breakdown */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Débito mensual por cuenta
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Carga de suscripciones frente al saldo disponible actual
              </p>
            </div>
          </div>

          {state.accounts.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">
              Agrega una cuenta bancaria o billetera en Cuentas para vincular tus
              débitos.
            </p>
          ) : (
            <div className="space-y-4">
              {accountLoad.map(
                ({
                  account,
                  accCurrency,
                  monthlyLoad,
                  count,
                  coverageRatio,
                  insufficient,
                }) => (
                  <div
                    key={account.id}
                    className="border-b border-slate-100 pb-3.5 last:border-b-0 last:pb-0 dark:border-slate-800/80"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ backgroundColor: account.accentColor }}
                          />
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {account.name}
                          </span>
                          <span className="text-xs text-slate-400">
                            · {count} {count === 1 ? 'servicio' : 'servicios'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          Saldo actual:{' '}
                          <span className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-200">
                            {maskMoney(account.balance, accCurrency)}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                          -{maskMoney(monthlyLoad, state.currency)}/mes
                        </div>
                        {insufficient && monthlyLoad > 0 && (
                          <div className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            Saldo insuficiente
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${
                          insufficient && monthlyLoad > 0
                            ? 'bg-rose-600'
                            : 'bg-indigo-600 dark:bg-indigo-500'
                        }`}
                        style={{
                          width: `${monthlyLoad > 0 ? Math.max(4, coverageRatio) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="mb-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Distribución por categoría
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Equivalente mensual de tus suscripciones activas
            </p>
          </div>
          <CategoryDonutChart
            slices={chartSlices}
            currency={state.currency}
            centerLabel="Mensual"
          />
        </div>
      </section>

      {/* Main Subscriptions List */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#151F34]">
            {(
              [
                ['all', 'Todas'],
                ['active', 'Activas'],
                ['auto', 'Auto-débito'],
                ['paused', 'Pausadas'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === k
                    ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar suscripción..."
                className="h-11 w-48 rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={onOpenNewSubscription}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap shrink-0 dark:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              <span>Nueva Suscripción</span>
            </button>
          </div>
        </div>

        {filteredSubs.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 py-14 text-center dark:border-slate-800">
            <CreditCard className="h-8 w-8 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              {subscriptions.length === 0
                ? 'Aún no has registrado suscripciones.'
                : 'Ninguna suscripción coincide con los filtros actuales.'}
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Registra pagos como streaming, software, gimnasio o servicios y
              elige de qué cuenta se debitarán cada mes.
            </p>
            <button
              type="button"
              onClick={onOpenNewSubscription}
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>Agregar primera suscripción</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredSubs.map((sub) => {
              const linkedAcc = accountMap.get(sub.accountId);
              const linkedAccCurr = linkedAcc
                ? getAccountCurrency(linkedAcc, state.currency)
                : state.currency;
              const requiredInAcc = convertCurrency(
                sub.amount,
                state.currency,
                linkedAccCurr,
                state.exchangeRates
              );
              const daysUntil = diffDays(todayISO, sub.nextBillingDate);
              const isPaused = sub.status !== 'active';
              const insufficient =
                linkedAcc && sub.status === 'active'
                  ? linkedAcc.balance < requiredInAcc
                  : false;

              return (
                <div
                  key={sub.id}
                  className={`flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 lg:flex-row lg:items-center ${
                    isPaused ? 'opacity-65' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {sub.name}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        {sub.provider}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {sub.category}
                      </span>
                      {sub.status !== 'active' && (
                        <>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                            {STATUS_LABEL[sub.status]}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {CYCLE_LABEL[sub.cycle]} · Día {sub.billingDay}
                      </span>
                      <span>
                        Próximo cobro:{' '}
                        <strong
                          className={`font-mono ${
                            daysUntil <= 0 && !isPaused
                              ? 'text-rose-600 dark:text-rose-400'
                              : daysUntil <= 3 && !isPaused
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {formatDateShort(sub.nextBillingDate)}
                        </strong>
                      </span>
                      {sub.lastDebitedDate && (
                        <span>
                          Último débito: {formatDateShort(sub.lastDebitedDate)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Account Selector + Actions */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex flex-col">
                      <select
                        value={sub.accountId}
                        onChange={(e) => onChangeAccount(sub, e.target.value)}
                        aria-label={`Cuenta para ${sub.name}`}
                        className={`h-9 rounded-lg border bg-white px-2.5 text-xs font-medium focus:border-[#0D9488] focus:outline-none dark:bg-slate-800 ${
                          insufficient
                            ? 'border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300'
                            : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {state.accounts.map((acc) => {
                          const accCurr = getAccountCurrency(acc, state.currency);
                          return (
                            <option key={acc.id} value={acc.id}>
                              Debitar de: {acc.name} (
                              {maskMoney(acc.balance, accCurr)})
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="min-w-[92px] text-right">
                      <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                        {maskMoney(sub.amount, state.currency)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {CYCLE_LABEL[sub.cycle]}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleAutoDebit(sub)}
                      title={
                        sub.autoDebit
                          ? 'Débito automático activado (clic para cambiar a manual)'
                          : 'Débito manual (clic para activar débito automático)'
                      }
                      className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap ${
                        sub.autoDebit
                          ? 'border-indigo-200 bg-indigo-50/70 text-indigo-700 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-300'
                          : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-400'
                      }`}
                    >
                      <Repeat className="h-4 w-4" />
                      <span>{sub.autoDebit ? 'Auto' : 'Manual'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDebitNow(sub)}
                      disabled={sub.status === 'cancelled'}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 whitespace-nowrap dark:bg-indigo-500 dark:hover:bg-indigo-600"
                    >
                      <Zap className="h-4 w-4" />
                      <span>Debitar ahora</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onChangeStatus(
                          sub,
                          sub.status === 'active' ? 'paused' : 'active'
                        )
                      }
                      title={
                        sub.status === 'active'
                          ? 'Pausar suscripción'
                          : 'Reactivar suscripción'
                      }
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:border-indigo-400 dark:border-slate-700 dark:text-slate-300"
                    >
                      {sub.status === 'active' ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditSubscription(sub)}
                      title="Editar suscripción"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:border-indigo-400 dark:border-slate-700 dark:text-slate-300"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteSubscription(sub.id)}
                      title="Eliminar suscripción"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:hover:border-rose-800"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
