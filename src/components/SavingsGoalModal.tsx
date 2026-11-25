import React, { useState } from 'react';
import { PiggyBank, Trash2, X } from 'lucide-react';
import { CurrencyCode, FinancialAccount, SavingsGoal } from '../types/finance';
import { formatCurrency, roundMoney } from '../utils/financeMath';

const GOAL_COLORS = [
  '#4F46E5',
  '#10B981',
  '#0EA5E9',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
];

interface SavingsGoalModalProps {
  currency: CurrencyCode;
  accounts: FinancialAccount[];
  editingGoal?: SavingsGoal;
  onSave: (goal: SavingsGoal) => void;
  onDelete?: (goalId: string) => void;
  onClose: () => void;
}

export const SavingsGoalModal: React.FC<SavingsGoalModalProps> = ({
  currency,
  accounts,
  editingGoal,
  onSave,
  onDelete,
  onClose,
}) => {
  const isEdit = Boolean(editingGoal);
  const [name, setName] = useState(editingGoal?.name ?? '');
  const [targetAmount, setTargetAmount] = useState(
    editingGoal ? String(editingGoal.targetAmount) : ''
  );
  const [currentAmount, setCurrentAmount] = useState(
    editingGoal ? String(editingGoal.currentAmount) : '0'
  );
  const [accountId, setAccountId] = useState(editingGoal?.accountId ?? '');
  const [targetDate, setTargetDate] = useState(editingGoal?.targetDate ?? '');
  const [color, setColor] = useState(editingGoal?.color ?? GOAL_COLORS[0]);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = parseFloat(targetAmount);
    const current = parseFloat(currentAmount || '0');
    if (!name.trim()) {
      setError('Ingresa el nombre de tu meta de ahorro.');
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      setError('La meta debe ser mayor a cero.');
      return;
    }
    if (!Number.isFinite(current) || current < 0) {
      setError('El monto actual no puede ser negativo.');
      return;
    }

    onSave({
      id: editingGoal?.id ?? `goal-${Date.now()}`,
      name: name.trim().slice(0, 80),
      targetAmount: roundMoney(target),
      currentAmount: roundMoney(current),
      ...(accountId ? { accountId } : {}),
      ...(targetDate ? { targetDate } : {}),
      color,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <PiggyBank className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {isEdit ? 'Editar Meta de Ahorro' : 'Nueva Meta de Ahorro'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Crea apartados para emergencias, compras o inversiones.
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Nombre del objetivo
            </label>
            <input
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Fondo de emergencia / Moto / Capital"
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Objetivo ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="2000.00"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                required
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Ahorrado hoy
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Cuenta vinculada (opcional)
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              >
                <option value="">Sin cuenta específica</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatCurrency(a.balance, currency)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Fecha meta (opcional)
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Color del objetivo
            </label>
            <div className="flex flex-wrap gap-2.5">
              {GOAL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-9 w-9 rounded-full border-2 transition-transform ${
                    color === c
                      ? 'scale-110 border-slate-900 dark:border-white'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            {isEdit && editingGoal && onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(editingGoal.id)}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
                <span>Eliminar</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-11 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-11 rounded-xl bg-indigo-600 px-5 text-xs font-bold text-white hover:bg-indigo-700 dark:bg-indigo-500"
              >
                {isEdit ? 'Guardar cambios' : 'Crear meta'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
