import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  CurrencyCode,
  CustomCategory,
  FinancialAccount,
  Subscription,
  SubscriptionCycle,
  SubscriptionStatus,
  TransactionCategory,
} from '../types/finance';
import { getExpenseCategories } from '../utils/categoryVisuals';
import { formatCurrency, getTodayISO } from '../utils/financeMath';

interface SubscriptionModalProps {
  currency: CurrencyCode;
  accounts: FinancialAccount[];
  customCategories?: CustomCategory[];
  editingSubscription?: Subscription;
  onSave: (sub: Subscription) => void;
  onClose: () => void;
}

const SUB_CATEGORIES: TransactionCategory[] = [
  'Suscripciones',
  'Ocio y Educación',
  'Operación y Negocio',
  'Salud y Seguros',
  'Vivienda y Servicios',
  'Transporte',
  'Otros Gastos',
];

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  currency,
  accounts,
  customCategories,
  editingSubscription,
  onSave,
  onClose,
}) => {
  const availableCategories = Array.from(
    new Set([
      ...SUB_CATEGORIES,
      ...getExpenseCategories(customCategories),
      ...(editingSubscription?.category ? [editingSubscription.category] : []),
    ])
  );
  const todayISO = getTodayISO();
  const isEdit = Boolean(editingSubscription);

  const [name, setName] = useState(editingSubscription?.name ?? '');
  const [provider, setProvider] = useState(editingSubscription?.provider ?? '');
  const [amount, setAmount] = useState(
    editingSubscription ? String(editingSubscription.amount) : ''
  );
  const [cycle, setCycle] = useState<SubscriptionCycle>(
    editingSubscription?.cycle ?? 'monthly'
  );
  const [nextBillingDate, setNextBillingDate] = useState(
    editingSubscription?.nextBillingDate ?? todayISO
  );
  const [billingDay, setBillingDay] = useState<number>(
    editingSubscription?.billingDay ?? Number(todayISO.slice(-2))
  );
  const [accountId, setAccountId] = useState(
    editingSubscription?.accountId ?? accounts[0]?.id ?? ''
  );
  const [category, setCategory] = useState<TransactionCategory>(
    editingSubscription?.category ?? 'Suscripciones'
  );
  const [autoDebit, setAutoDebit] = useState<boolean>(
    editingSubscription?.autoDebit ?? true
  );
  const [status, setStatus] = useState<SubscriptionStatus>(
    editingSubscription?.status ?? 'active'
  );
  const [notes, setNotes] = useState(editingSubscription?.notes ?? '');

  const handleNextDateChange = (iso: string) => {
    setNextBillingDate(iso);
    const parsedDay = Number(iso.split('-')[2]);
    if (Number.isFinite(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
      setBillingDay(parsedDay);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    if (!name.trim() || !accountId || !Number.isFinite(numAmount) || numAmount <= 0) {
      return;
    }

    onSave({
      id: editingSubscription?.id ?? `sub-${Date.now()}`,
      name: name.trim(),
      provider: (provider.trim() || name.trim()).slice(0, 80),
      amount: Math.round((numAmount + Number.EPSILON) * 100) / 100,
      cycle,
      billingDay: Math.min(31, Math.max(1, Math.floor(billingDay || 1))),
      nextBillingDate,
      accountId,
      category,
      autoDebit,
      status,
      lastDebitedDate: editingSubscription?.lastDebitedDate,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111622]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3.5 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {isEdit ? 'Editar Suscripción' : 'Nueva Suscripción Mensual'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Asigna la cuenta exacta de donde se debitará cada ciclo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {accounts.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Necesitas crear al menos una cuenta bancaria o de efectivo antes de
            vincular una suscripción.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nombre del servicio
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Plan Familiar 4K"
                  maxLength={80}
                  required
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Proveedor / Empresa
                </label>
                <input
                  type="text"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  placeholder="Ej. Netflix, Spotify, Gym"
                  maxLength={80}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Monto ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  required
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Frecuencia
                </label>
                <select
                  value={cycle}
                  onChange={(e) => setCycle(e.target.value as SubscriptionCycle)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="monthly">Mensual</option>
                  <option value="yearly">Anual</option>
                  <option value="weekly">Semanal</option>
                </select>
              </div>

              <div className="col-span-2 sm:col-span-1">
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Próximo cobro
                </label>
                <input
                  type="date"
                  value={nextBillingDate}
                  onChange={(e) => handleNextDateChange(e.target.value)}
                  required
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Cuenta donde se debita
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                required
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} — Saldo: {formatCurrency(acc.balance, currency)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Categoría contable
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as TransactionCategory)
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Estado
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as SubscriptionStatus)
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="active">Activa</option>
                  <option value="paused">Pausada</option>
                  <option value="cancelled">Cancelada</option>
                </select>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200/80 p-3 text-xs dark:border-slate-800">
              <input
                type="checkbox"
                checked={autoDebit}
                onChange={(e) => setAutoDebit(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-[#0D9488]"
              />
              <div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Debitar automáticamente al vencer la fecha de cobro
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Cuando llegue la fecha indicada, se descontará el monto de la
                  cuenta seleccionada y se registrará el gasto en tu historial.
                </div>
              </div>
            </label>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Notas (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={250}
                placeholder="Plan, usuario o recordatorio..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-10 rounded-lg bg-[#0D9488] px-5 text-xs font-semibold text-white hover:bg-[#0F766E]"
              >
                {isEdit ? 'Guardar cambios' : 'Crear suscripción'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
