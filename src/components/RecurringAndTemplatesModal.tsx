import React, { useState } from 'react';
import {
  Pause,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  CategorizationRule,
  CurrencyCode,
  CustomCategory,
  FinancialAccount,
  QuickTemplate,
  RecurringCycle,
  RecurringRule,
  TransactionCategory,
  TransactionType,
} from '../types/finance';
import {
  getExpenseCategories,
  getIncomeCategories,
} from '../utils/categoryVisuals';
import {
  formatCurrency,
  formatDateShort,
  getAccountCurrency,
  getTodayISO,
} from '../utils/financeMath';

interface RecurringAndTemplatesModalProps {
  initialTab?: 'templates' | 'recurring' | 'categorization';
  currency: CurrencyCode;
  accounts: FinancialAccount[];
  customCategories?: CustomCategory[];
  quickTemplates: QuickTemplate[];
  recurringRules: RecurringRule[];
  categorizationRules?: CategorizationRule[];
  onSaveTemplates: (next: QuickTemplate[]) => void;
  onRunTemplate: (template: QuickTemplate) => void;
  onSaveRecurringRules: (next: RecurringRule[]) => void;
  onRunRecurringNow: (rule: RecurringRule) => void;
  onSaveCategorizationRules?: (next: CategorizationRule[]) => void;
  onClose: () => void;
}

const CYCLE_LABELS: Record<RecurringCycle, string> = {
  monthly: 'Mensual',
  biweekly: 'Quincenal',
  weekly: 'Semanal',
};

export const RecurringAndTemplatesModal: React.FC<
  RecurringAndTemplatesModalProps
> = ({
  initialTab = 'templates',
  currency,
  accounts,
  customCategories,
  quickTemplates,
  recurringRules,
  categorizationRules = [],
  onSaveTemplates,
  onRunTemplate,
  onSaveRecurringRules,
  onRunRecurringNow,
  onSaveCategorizationRules,
  onClose,
}) => {
  const incomeCats = getIncomeCategories(customCategories);
  const expenseCats = getExpenseCategories(customCategories);
  const todayISO = getTodayISO();
  const [tab, setTab] = useState<'templates' | 'recurring' | 'categorization'>(
    initialTab
  );

  // Quick template form state
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplAmount, setTplAmount] = useState('');
  const [tplType, setTplType] = useState<TransactionType>('expense');
  const [tplCat, setTplCat] = useState<TransactionCategory>('Alimentación');
  const [tplAccountId, setTplAccountId] = useState(accounts[0]?.id ?? '');

  // Recurring rule form state
  const [recName, setRecName] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recType, setRecType] = useState<TransactionType>('income');
  const [recCat, setRecCat] = useState<TransactionCategory>('Salario y Honorarios');
  const [recAccountId, setRecAccountId] = useState(accounts[0]?.id ?? '');
  const [recCycle, setRecCycle] = useState<RecurringCycle>('monthly');
  const [recNextDate, setRecNextDate] = useState(todayISO);
  const [recAutoRun, setRecAutoRun] = useState(true);

  // Auto-categorization rule form state
  const [catKeyword, setCatKeyword] = useState('');
  const [catMatchType, setCatMatchType] = useState<'contains' | 'startsWith'>(
    'contains'
  );
  const [catType, setCatType] = useState<TransactionType>('expense');
  const [catTarget, setCatTarget] = useState<TransactionCategory>('Alimentación');
  const [catAccountId, setCatAccountId] = useState('');

  const handleAddTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(tplAmount);
    if (!tplName.trim() || !Number.isFinite(num) || num <= 0) return;
    const chosenAcc = accounts.find((a) => a.id === tplAccountId);
    const next: QuickTemplate = {
      id: `tpl-${Date.now()}`,
      name: tplName.trim().slice(0, 60),
      description: (tplDesc.trim() || tplName.trim()).slice(0, 140),
      amount: Math.round(num * 100) / 100,
      type: tplType,
      category: tplCat,
      accountId: tplAccountId || undefined,
      currency: chosenAcc ? getAccountCurrency(chosenAcc, currency) : currency,
    };
    onSaveTemplates([next, ...quickTemplates].slice(0, 20));
    setTplName('');
    setTplDesc('');
    setTplAmount('');
  };

  const handleDeleteTemplate = (id: string) => {
    onSaveTemplates(quickTemplates.filter((t) => t.id !== id));
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(recAmount);
    if (!recName.trim() || !Number.isFinite(num) || num <= 0 || !recAccountId)
      return;
    const chosenAcc = accounts.find((a) => a.id === recAccountId);
    const billingDay = Math.min(
      31,
      Math.max(1, Number(recNextDate.split('-')[2]) || 1)
    );
    const next: RecurringRule = {
      id: `rec-${Date.now()}`,
      name: recName.trim().slice(0, 80),
      description: recName.trim().slice(0, 140),
      amount: Math.round(num * 100) / 100,
      type: recType,
      category: recCat,
      accountId: recAccountId,
      cycle: recCycle,
      billingDay,
      nextRunDate: recNextDate,
      autoRun: recAutoRun,
      status: 'active',
      currency: chosenAcc ? getAccountCurrency(chosenAcc, currency) : currency,
    };
    onSaveRecurringRules([next, ...recurringRules].slice(0, 30));
    setRecName('');
    setRecAmount('');
  };

  const handleToggleRuleStatus = (id: string) => {
    onSaveRecurringRules(
      recurringRules.map((r) =>
        r.id === id
          ? { ...r, status: r.status === 'active' ? 'paused' : 'active' }
          : r
      )
    );
  };

  const handleDeleteRule = (id: string) => {
    onSaveRecurringRules(recurringRules.filter((r) => r.id !== id));
  };

  const handleAddCategorizationRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveCategorizationRules) return;
    const kw = catKeyword.trim().slice(0, 60);
    if (!kw) return;
    const next: CategorizationRule = {
      id: `catrule-${Date.now()}`,
      keyword: kw,
      matchType: catMatchType,
      type: catType,
      category: catTarget,
      ...(catAccountId ? { accountId: catAccountId } : {}),
      enabled: true,
    };
    onSaveCategorizationRules([next, ...categorizationRules].slice(0, 50));
    setCatKeyword('');
  };

  const handleToggleCategorizationRule = (id: string) => {
    if (!onSaveCategorizationRules) return;
    onSaveCategorizationRules(
      categorizationRules.map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r
      )
    );
  };

  const handleDeleteCategorizationRule = (id: string) => {
    if (!onSaveCategorizationRules) return;
    onSaveCategorizationRules(categorizationRules.filter((r) => r.id !== id));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              {tab === 'templates' ? (
                <Zap className="h-5 w-5" />
              ) : tab === 'recurring' ? (
                <Repeat className="h-5 w-5" />
              ) : (
                <Sparkles className="h-5 w-5" />
              )}
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Automatización, Plantillas y Reglas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                1-toque, movimientos recurrentes y auto-categorización inteligente.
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

        <div className="border-b border-slate-200 px-6 py-3 dark:border-slate-800">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-[#151F34]">
            <button
              type="button"
              onClick={() => setTab('templates')}
              className={`h-10 rounded-lg px-2 text-xs font-bold transition-colors ${
                tab === 'templates'
                  ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              1-toque ({quickTemplates.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('recurring')}
              className={`h-10 rounded-lg px-2 text-xs font-bold transition-colors ${
                tab === 'recurring'
                  ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Recurrentes ({recurringRules.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('categorization')}
              className={`h-10 rounded-lg px-2 text-xs font-bold transition-colors ${
                tab === 'categorization'
                  ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Auto-categoría ({categorizationRules.length})
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {tab === 'templates' ? (
            <>
              <form
                onSubmit={handleAddTemplate}
                className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]"
              >
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Crear nueva plantilla rápida
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    maxLength={60}
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="Nombre corto (ej. Café)"
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    required
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={tplAmount}
                    onChange={(e) => setTplAmount(e.target.value)}
                    placeholder="Monto"
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    required
                  />
                  <select
                    value={tplType}
                    onChange={(e) => {
                      const next = e.target.value as TransactionType;
                      setTplType(next);
                      setTplCat(
                        next === 'income' ? incomeCats[0] : expenseCats[0]
                      );
                    }}
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    <option value="expense">Gasto</option>
                    <option value="income">Ingreso</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <select
                    value={tplCat}
                    onChange={(e) =>
                      setTplCat(e.target.value as TransactionCategory)
                    }
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    {(tplType === 'income' ? incomeCats : expenseCats).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>

                  <select
                    value={tplAccountId}
                    onChange={(e) => setTplAccountId(e.target.value)}
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({getAccountCurrency(a, currency)})
                      </option>
                    ))}
                  </select>

                  <button
                    type="submit"
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 dark:bg-indigo-500"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Guardar plantilla</span>
                  </button>
                </div>
              </form>

              {quickTemplates.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400 dark:border-slate-800">
                  No has creado plantillas rápidas todavía. Crea una arriba para registrar tus gastos diarios con un solo toque.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white px-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#151F34]/60">
                  {quickTemplates.map((tpl) => {
                    const acc = accounts.find((a) => a.id === tpl.accountId);
                    const tplCurr =
                      tpl.currency ?? getAccountCurrency(acc, currency);
                    return (
                      <div
                        key={tpl.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {tpl.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tpl.category}
                            {acc ? ` · ${acc.name}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${
                              tpl.type === 'income'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {tpl.type === 'income' ? '+' : '-'}
                            {formatCurrency(tpl.amount, tplCurr)}
                          </span>

                          <button
                            type="button"
                            onClick={() => onRunTemplate(tpl)}
                            className="inline-flex h-9 items-center gap-1 rounded-xl bg-indigo-600 px-3 text-[11px] font-bold text-white hover:bg-indigo-700 dark:bg-indigo-500"
                          >
                            <Zap className="h-3.5 w-3.5" />
                            <span>Registrar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(tpl.id)}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                            aria-label="Eliminar plantilla"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : tab === 'recurring' ? (
            <>
              <form
                onSubmit={handleAddRule}
                className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]"
              >
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Programar ingreso o gasto recurrente
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    maxLength={80}
                    value={recName}
                    onChange={(e) => setRecName(e.target.value)}
                    placeholder="Ej. Salario / Alquiler"
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    required
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={recAmount}
                    onChange={(e) => setRecAmount(e.target.value)}
                    placeholder="Monto"
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    required
                  />
                  <select
                    value={recType}
                    onChange={(e) => {
                      const next = e.target.value as TransactionType;
                      setRecType(next);
                      setRecCat(
                        next === 'income' ? incomeCats[0] : expenseCats[0]
                      );
                    }}
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    <option value="income">Ingreso fijo</option>
                    <option value="expense">Gasto fijo</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <select
                    value={recCat}
                    onChange={(e) =>
                      setRecCat(e.target.value as TransactionCategory)
                    }
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    {(recType === 'income' ? incomeCats : expenseCats).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>

                  <select
                    value={recAccountId}
                    onChange={(e) => setRecAccountId(e.target.value)}
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    required
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({getAccountCurrency(a, currency)})
                      </option>
                    ))}
                  </select>

                  <select
                    value={recCycle}
                    onChange={(e) =>
                      setRecCycle(e.target.value as RecurringCycle)
                    }
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    <option value="monthly">Mensual</option>
                    <option value="biweekly">Quincenal</option>
                    <option value="weekly">Semanal</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span>Próxima fecha:</span>
                      <input
                        type="date"
                        value={recNextDate}
                        onChange={(e) => setRecNextDate(e.target.value)}
                        className="h-10 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                        required
                      />
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={recAutoRun}
                        onChange={(e) => setRecAutoRun(e.target.checked)}
                        className="h-4 w-4 rounded accent-indigo-600"
                      />
                      <span>Ejecutar automático al vencer</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={accounts.length === 0}
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Agregar regla</span>
                  </button>
                </div>
              </form>

              {recurringRules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400 dark:border-slate-800">
                  Sin reglas recurrentes todavía. Configura tu sueldo o renta mensual para que Kaudal los registre automáticamente en fecha.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white px-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#151F34]/60">
                  {recurringRules.map((rule) => {
                    const acc = accounts.find((a) => a.id === rule.accountId);
                    const rCurr =
                      rule.currency ?? getAccountCurrency(acc, currency);
                    return (
                      <div
                        key={rule.id}
                        className={`flex flex-wrap items-center justify-between gap-3 py-3 text-xs ${
                          rule.status === 'paused' ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {rule.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {CYCLE_LABELS[rule.cycle]} · Próx:{' '}
                            <strong className="font-mono text-slate-700 dark:text-slate-200">
                              {formatDateShort(rule.nextRunDate)}
                            </strong>
                            {acc ? ` · ${acc.name}` : ''}
                            {rule.autoRun ? ' · Auto' : ' · Manual'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${
                              rule.type === 'income'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {rule.type === 'income' ? '+' : '-'}
                            {formatCurrency(rule.amount, rCurr)}
                          </span>

                          <button
                            type="button"
                            onClick={() => onRunRecurringNow(rule)}
                            className="inline-flex h-9 items-center gap-1 rounded-xl bg-indigo-50 px-3 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300"
                          >
                            <Zap className="h-3.5 w-3.5" />
                            <span>Aplicar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleRuleStatus(rule.id)}
                            title={rule.status === 'active' ? 'Pausar' : 'Reactivar'}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                          >
                            {rule.status === 'active' ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteRule(rule.id)}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                            aria-label="Eliminar regla"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <form
                onSubmit={handleAddCategorizationRule}
                className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]"
              >
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Regla automática al escribir o importar del banco (CSV)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cuando la descripción incluya tu palabra clave (ej. &quot;LA COLONIA&quot;, &quot;WALMART&quot;, &quot;ENEL&quot;), Kaudal asignará la categoría automáticamente.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    maxLength={60}
                    value={catKeyword}
                    onChange={(e) => setCatKeyword(e.target.value)}
                    placeholder="Palabra clave (ej. LA COLONIA)"
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    required
                  />
                  <select
                    value={catMatchType}
                    onChange={(e) =>
                      setCatMatchType(e.target.value as 'contains' | 'startsWith')
                    }
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    <option value="contains">Contiene el texto</option>
                    <option value="startsWith">Empieza por</option>
                  </select>
                  <select
                    value={catType}
                    onChange={(e) => {
                      const next = e.target.value as TransactionType;
                      setCatType(next);
                      setCatTarget(
                        next === 'income' ? incomeCats[0] : expenseCats[0]
                      );
                    }}
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    <option value="expense">Para Gastos</option>
                    <option value="income">Para Ingresos</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <select
                    value={catTarget}
                    onChange={(e) =>
                      setCatTarget(e.target.value as TransactionCategory)
                    }
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    {(catType === 'income' ? incomeCats : expenseCats).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>

                  <select
                    value={catAccountId}
                    onChange={(e) => setCatAccountId(e.target.value)}
                    className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  >
                    <option value="">Cualquier cuenta</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        Sugerir: {a.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="submit"
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 dark:bg-indigo-500"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Crear regla</span>
                  </button>
                </div>
              </form>

              {categorizationRules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400 dark:border-slate-800">
                  Aún no tienes reglas de auto-categorización. Crea una arriba para clasificar tus comercios favoritos al instante.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white px-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#151F34]/60">
                  {categorizationRules.map((rule) => {
                    const acc = rule.accountId
                      ? accounts.find((a) => a.id === rule.accountId)
                      : undefined;
                    return (
                      <div
                        key={rule.id}
                        className={`flex flex-wrap items-center justify-between gap-3 py-3 text-xs ${
                          rule.enabled ? '' : 'opacity-55'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                            <span className="rounded-lg bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              {rule.matchType === 'startsWith'
                                ? 'Empieza: '
                                : 'Contiene: '}
                              &quot;{rule.keyword}&quot;
                            </span>
                            <span>→ {rule.category}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {rule.type === 'income' ? 'Ingreso' : 'Gasto'}
                            {acc ? ` · Sugerir cuenta: ${acc.name}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleCategorizationRule(rule.id)}
                            className={`h-9 rounded-xl border px-3 text-[11px] font-bold ${
                              rule.enabled
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-400'
                            }`}
                          >
                            {rule.enabled ? 'Activa' : 'Pausada'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteCategorizationRule(rule.id)}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                            aria-label="Eliminar regla de categorización"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
