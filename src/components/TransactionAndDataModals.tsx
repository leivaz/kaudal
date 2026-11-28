import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  Loader2,
  RotateCcw,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CategorizationRule,
  CategoryBudget,
  CurrencyCode,
  CustomCategory,
  ExchangeRates,
  FinancialAccount,
  FinanceState,
  Transaction,
  TransactionCategory,
  TransactionType,
} from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import {
  getCategoryVisual,
  getExpenseCategories,
  getIncomeCategories,
} from '../utils/categoryVisuals';
import {
  convertCurrency,
  getAccountCurrency,
  getTodayISO,
  getTxAmountInBase,
  roundMoney,
} from '../utils/financeMath';
import { compressReceiptImage, sanitizeSafeImageDataUrl } from '../utils/imageCompress';
import { findMatchingCategorizationRule } from '../utils/categorizationRules';
import { auth } from '../firebase';

const QUICK_TAGS = ['Personal', 'Trabajo', 'Casa', 'Negocio', 'Urgente', 'Reembolsable'];

export const NewTransactionModal: React.FC<{
  currency: CurrencyCode;
  accounts: FinancialAccount[];
  customCategories?: CustomCategory[];
  budgets?: CategoryBudget[];
  transactions?: Transaction[];
  exchangeRates?: ExchangeRates;
  categorizationRules?: CategorizationRule[];
  initialType?: TransactionType;
  editingTransaction?: Transaction;
  prefillTransaction?: Transaction;
  onOpenCustomCategories?: () => void;
  onClose: () => void;
  onSave: (tx: Transaction, previousTx?: Transaction) => void;
}> = ({
  currency,
  accounts,
  customCategories,
  budgets,
  transactions,
  exchangeRates,
  categorizationRules,
  initialType = 'expense',
  editingTransaction,
  prefillTransaction,
  onOpenCustomCategories,
  onClose,
  onSave,
}) => {
  const incomeCategories = getIncomeCategories(customCategories);
  const expenseCategories = getExpenseCategories(customCategories);
  const isEdit = Boolean(editingTransaction);
  const sourceTx = editingTransaction ?? prefillTransaction;
  const [type, setType] = useState<TransactionType>(
    sourceTx?.type ?? initialType
  );
  const [description, setDescription] = useState(
    sourceTx?.description ?? ''
  );
  const [amount, setAmount] = useState(
    sourceTx ? String(sourceTx.amount) : ''
  );
  const [date, setDate] = useState(editingTransaction?.date ?? getTodayISO());
  const [category, setCategory] = useState<TransactionCategory>(
    sourceTx?.category ??
      (initialType === 'income' ? incomeCategories[0] : expenseCategories[0])
  );
  const [accountId, setAccountId] = useState(
    sourceTx?.accountId ?? accounts[0]?.id ?? ''
  );
  const [recurring, setRecurring] = useState(
    Boolean(sourceTx?.recurring)
  );
  const { maskMoney } = usePrivacy();
  const [notes, setNotes] = useState(sourceTx?.notes ?? '');
  const [tags, setTags] = useState<string[]>(sourceTx?.tags ?? []);
  const [customTag, setCustomTag] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | undefined>(
    editingTransaction?.receiptDataUrl
  );
  const [compressingReceipt, setCompressingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanAppliedBanner, setScanAppliedBanner] = useState(false);
  const [categoryManuallyPicked, setCategoryManuallyPicked] = useState(
    Boolean(sourceTx)
  );
  const [accountManuallyPicked, setAccountManuallyPicked] = useState(
    Boolean(sourceTx)
  );
  const [appliedRule, setAppliedRule] = useState<CategorizationRule | null>(null);

  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const receiptScanInputRef = useRef<HTMLInputElement | null>(null);

  const selectedAcc = accounts.find((a) => a.id === accountId);
  const txCurrency = selectedAcc
    ? getAccountCurrency(selectedAcc, currency)
    : editingTransaction?.currency ?? currency;

  const categories = type === 'income' ? incomeCategories : expenseCategories;
  const visualCategories = useMemo(
    () => Array.from(new Set([...categories, category])),
    [categories, category]
  );

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const nextCats = nextType === 'income' ? incomeCategories : expenseCategories;
    if (!nextCats.includes(category)) {
      setCategory(nextCats[0]);
    }
    if (!isEdit && !categoryManuallyPicked && description.trim()) {
      const rule = findMatchingCategorizationRule(
        description,
        categorizationRules,
        nextType
      );
      if (rule && rule.type === nextType) {
        setCategory(rule.category);
        setAppliedRule(rule);
      } else {
        setAppliedRule(null);
      }
    }
  };

  const handleDescriptionChange = (nextDesc: string) => {
    setDescription(nextDesc);
    if (isEdit || categoryManuallyPicked) return;
    const matched = findMatchingCategorizationRule(
      nextDesc,
      categorizationRules,
      type
    );
    if (matched) {
      setAppliedRule(matched);
      if (matched.type !== type) {
        setType(matched.type);
      }
      setCategory(matched.category);
      if (
        matched.accountId &&
        !accountManuallyPicked &&
        accounts.some((a) => a.id === matched.accountId)
      ) {
        setAccountId(matched.accountId);
      }
    } else {
      setAppliedRule(null);
    }
  };

  const toggleTag = (tag: string) => {
    const clean = tag.trim().slice(0, 32);
    if (!clean) return;
    setTags((prev) =>
      prev.includes(clean)
        ? prev.filter((t) => t !== clean)
        : prev.length < 10
        ? [...prev, clean]
        : prev
    );
  };

  const handleAddCustomTag = () => {
    const clean = customTag.trim().slice(0, 32);
    if (!clean) return;
    if (!tags.includes(clean) && tags.length < 10) {
      setTags((prev) => [...prev, clean]);
    }
    setCustomTag('');
  };

  const handleReceiptSelected = async (file: File) => {
    setReceiptError(null);
    setCompressingReceipt(true);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed);
    } catch (err) {
      setReceiptError(
        err instanceof Error ? err.message : 'No se pudo procesar la foto.'
      );
    } finally {
      setCompressingReceipt(false);
    }
  };

  const scanReceiptWithAI = async (imageDataUrl: string) => {
    setScanError(null);
    setScanAppliedBanner(false);
    setScanningReceipt(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error(
          'Inicia sesión con tu cuenta verificada para usar el escaneo con IA.'
        );
      }
      const resp = await fetch('/api/receipts/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          imageDataUrl,
          expenseCategories,
          incomeCategories,
          defaultCurrency: txCurrency,
        }),
      });
      const rawText = await resp.text();
      let payload: {
        error?: string;
        description?: string;
        amount?: number | null;
        date?: string;
        type?: TransactionType;
        currency?: CurrencyCode;
        category?: string;
        notes?: string;
      } = {};
      if (rawText.trim()) {
        try {
          const parsedJson: unknown = JSON.parse(rawText);
          if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
            payload = parsedJson as typeof payload;
          }
        } catch {
          if (!resp.ok) {
            throw new Error(
              resp.status === 404 || resp.status === 405
                ? 'El servicio de escaneo con IA no está disponible en este servidor.'
                : `El servidor respondió con un formato inesperado (HTTP ${resp.status}).`
            );
          }
          throw new Error(
            'El servicio de escaneo devolvió una respuesta no válida.'
          );
        }
      }
      if (!resp.ok) {
        throw new Error(
          payload.error ||
            (resp.status === 404 || resp.status === 405
              ? `El servicio de escaneo con IA no está disponible en este servidor (HTTP ${resp.status}).`
              : resp.status === 413
              ? 'La imagen es demasiado pesada para analizarla. Intenta con una foto más pequeña.'
              : resp.status === 504 || resp.status === 502
              ? 'La lectura automática tardó demasiado. La foto quedó adjunta; puedes completar los datos manualmente.'
              : `No se pudo analizar el recibo en este momento (HTTP ${resp.status}).`)
        );
      }
      if (!rawText.trim()) {
        throw new Error(
          'El servicio de escaneo devolvió una respuesta vacía. Verifica la configuración del servidor e intenta de nuevo.'
        );
      }

      const detectedType: TransactionType =
        payload.type === 'income' ? 'income' : 'expense';
      setType(detectedType);

      if (payload.description) {
        setDescription(payload.description);
      }
      if (typeof payload.amount === 'number' && payload.amount > 0) {
        setAmount(String(payload.amount));
      }
      if (payload.date) {
        setDate(payload.date);
      }
      if (payload.notes) {
        setNotes(payload.notes);
      }
      if (payload.category) {
        setCategory(payload.category as TransactionCategory);
        setCategoryManuallyPicked(true);
        setAppliedRule(null);
      }
      if (
        (payload.currency === 'NIO' || payload.currency === 'USD') &&
        !accountManuallyPicked
      ) {
        const currentAccCurr = selectedAcc
          ? getAccountCurrency(selectedAcc, currency)
          : currency;
        if (currentAccCurr !== payload.currency) {
          const matchingAcc = accounts.find(
            (a) => getAccountCurrency(a, currency) === payload.currency
          );
          if (matchingAcc) {
            setAccountId(matchingAcc.id);
          }
        }
      }

      setScanAppliedBanner(true);
    } catch (err) {
      setScanError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer el recibo automáticamente.'
      );
    } finally {
      setScanningReceipt(false);
    }
  };

  const handleScanFilePicked = async (file: File) => {
    setReceiptError(null);
    setScanError(null);
    setCompressingReceipt(true);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed);
      setCompressingReceipt(false);
      await scanReceiptWithAI(compressed);
    } catch (err) {
      setCompressingReceipt(false);
      setScanError(
        err instanceof Error ? err.message : 'No se pudo procesar la foto.'
      );
    }
  };

  const liveBudgetInfo = useMemo(() => {
    if (type !== 'expense' || !budgets || budgets.length === 0) return null;
    const match = budgets.find(
      (b) =>
        b.category.trim().toLowerCase() === category.trim().toLowerCase() &&
        b.monthlyLimit > 0
    );
    if (!match) return null;

    const currentMonth = (date || getTodayISO()).slice(0, 7);
    const existingSpent = (transactions ?? []).reduce((sum, tx) => {
      if (
        tx.isTransfer ||
        tx.type !== 'expense' ||
        tx.category.trim().toLowerCase() !== category.trim().toLowerCase() ||
        !tx.date.startsWith(currentMonth) ||
        (editingTransaction && tx.id === editingTransaction.id)
      ) {
        return sum;
      }
      return sum + getTxAmountInBase(tx, accounts, currency, exchangeRates);
    }, 0);

    const parsedAmt = parseFloat(amount);
    const typedBase =
      Number.isFinite(parsedAmt) && parsedAmt > 0
        ? convertCurrency(parsedAmt, txCurrency, currency, exchangeRates)
        : 0;
    const projected = roundMoney(existingSpent + typedBase);
    const limit = roundMoney(match.monthlyLimit);
    const pct = limit > 0 ? Math.round((projected / limit) * 100) : 0;
    const excess = roundMoney(projected - limit);

    return {
      existingSpent: roundMoney(existingSpent),
      projected,
      limit,
      pct,
      excess,
    };
  }, [
    type,
    budgets,
    category,
    date,
    transactions,
    editingTransaction,
    accounts,
    currency,
    exchangeRates,
    amount,
    txCurrency,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!description.trim() || !Number.isFinite(num) || num <= 0) return;

    onSave(
      {
        ...(editingTransaction ?? {}),
        id: editingTransaction?.id ?? `tx-${Date.now()}`,
        date,
        description: description.trim().slice(0, 140),
        amount: Math.round((num + Number.EPSILON) * 100) / 100,
        currency: txCurrency,
        type,
        category,
        accountId: accountId || undefined,
        recurring,
        notes: notes.trim() ? notes.trim().slice(0, 250) : undefined,
        tags: tags.length > 0 ? tags : undefined,
        receiptDataUrl: receiptDataUrl || undefined,
      },
      editingTransaction
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[93vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3.5 dark:border-slate-800">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {isEdit ? 'Editar Movimiento' : 'Nuevo Movimiento Financiero'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <input
          ref={receiptScanInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleScanFilePicked(file);
            e.target.value = '';
          }}
          className="hidden"
        />

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Expense / Income Toggle */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1.5 dark:bg-[#151F34]">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              className={`h-11 rounded-xl px-3 text-xs font-bold transition-colors sm:text-sm ${
                type === 'expense'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Gasto / Egreso
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              className={`h-11 rounded-xl px-3 text-xs font-bold transition-colors sm:text-sm ${
                type === 'income'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Ingreso
            </button>
          </div>

          {/* 1-Hand Hero Amount Input + AI Receipt Scan Shortcut */}
          <div
            className={`rounded-2xl border p-4 transition-colors ${
              type === 'income'
                ? 'border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20'
                : 'border-rose-200/80 bg-rose-50/40 dark:border-rose-900/40 dark:bg-rose-950/15'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Monto ({txCurrency})
              </label>
              {!isEdit && (
                <button
                  type="button"
                  disabled={scanningReceipt || compressingReceipt}
                  onClick={() => receiptScanInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-[11px] font-bold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                >
                  {scanningReceipt ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ScanLine className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {scanningReceipt ? 'Leyendo recibo...' : 'Escanear recibo con IA'}
                  </span>
                </button>
              )}
            </div>

            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`font-mono text-2xl font-bold ${
                  type === 'income'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {txCurrency === 'NIO' ? 'C$' : '$'}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                autoFocus={!isEdit}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full bg-transparent font-mono text-3xl font-bold tracking-tight tabular-nums text-slate-900 placeholder:text-slate-300 focus:outline-none sm:text-4xl dark:text-white dark:placeholder:text-slate-600"
                required
              />
            </div>

            {scanAppliedBanner && (
              <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-emerald-100/80 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Datos detectados del recibo — verifica antes de guardar.</span>
              </div>
            )}
            {scanError && (
              <div className="mt-2.5 flex items-start justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/90 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{scanError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setScanError(null)}
                  className="shrink-0 rounded-lg p-0.5 text-amber-700 hover:bg-amber-200/50 dark:text-amber-300 dark:hover:bg-amber-900/50"
                  aria-label="Cerrar aviso"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Quick Account Chips */}
          {accounts.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Cuenta / Efectivo
              </label>
              <div className="flex flex-wrap gap-2">
                {accounts.slice(0, 4).map((acc) => {
                  const accCurr = getAccountCurrency(acc, currency);
                  const active = acc.id === accountId;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        setAccountId(acc.id);
                        setAccountManuallyPicked(true);
                      }}
                      className={`flex min-h-10 items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition-all ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-800 shadow-xs dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-indigo-200'
                          : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-300'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: acc.accentColor || '#4F46E5' }}
                      />
                      <span className="max-w-[120px] truncate font-bold">
                        {acc.name}
                      </span>
                      <span className="font-mono text-[11px] font-semibold opacity-80">
                        {maskMoney(acc.balance, accCurr)}
                      </span>
                    </button>
                  );
                })}
              </div>
              {accounts.length > 4 && (
                <select
                  value={accountId}
                  onChange={(e) => {
                    setAccountId(e.target.value);
                    setAccountManuallyPicked(true);
                  }}
                  className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                >
                  {accounts.map((acc) => {
                    const accCurr = getAccountCurrency(acc, currency);
                    return (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({accCurr} · {maskMoney(acc.balance, accCurr)})
                      </option>
                    );
                  })}
                </select>
              )}
            </div>
          )}

          {/* Description + Date */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Descripción
              </label>
              <input
                type="text"
                maxLength={140}
                value={description}
                onChange={(e) => handleDescriptionChange(e.target.value)}
                placeholder="Ej. Supermercado La Colonia / Uber"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none sm:text-base dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                required
              />
            </div>
            <div className="sm:col-span-5">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Fecha
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                required
              />
            </div>
          </div>

          {appliedRule && (
            <div className="flex items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3 py-2 text-xs font-semibold text-indigo-700 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>
                Regla aplicada: &ldquo;{appliedRule.keyword}&rdquo; → {appliedRule.category}
              </span>
            </div>
          )}

          {/* Visual Category Grid */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Categoría
              </label>
              {onOpenCustomCategories && (
                <button
                  type="button"
                  onClick={onOpenCustomCategories}
                  className="text-[11px] font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  + Personalizar
                </button>
              )}
            </div>
            <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
              {visualCategories.map((cat, idx) => {
                const visual = getCategoryVisual(cat, idx, customCategories);
                const Icon = visual.icon;
                const active = cat === category;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat as TransactionCategory);
                      setCategoryManuallyPicked(true);
                      setAppliedRule(null);
                    }}
                    className={`flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all ${
                      active
                        ? 'border-indigo-600 bg-indigo-50/80 text-indigo-900 shadow-xs ring-1 ring-indigo-600/20 dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-white'
                        : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-indigo-300 dark:border-slate-800 dark:bg-[#151F34] dark:text-slate-300'
                    }`}
                  >
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                      style={{ backgroundColor: visual.color }}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="line-clamp-2 text-[11px] font-bold leading-tight">
                      {cat}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Category Monthly Budget Alert */}
          {liveBudgetInfo && (
            <div
              className={`rounded-2xl border p-3 text-xs ${
                liveBudgetInfo.pct >= 100
                  ? 'border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200'
                  : liveBudgetInfo.pct >= 75
                  ? 'border-amber-200 bg-amber-50/80 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200'
                  : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/25 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-bold">
                <span>Presupuesto mensual · {category}</span>
                <span className="font-mono tabular-nums">{liveBudgetInfo.pct}%</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/80 dark:bg-slate-900/60">
                <div
                  className={`h-full rounded-full transition-all ${
                    liveBudgetInfo.pct >= 100
                      ? 'bg-rose-500'
                      : liveBudgetInfo.pct >= 75
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, liveBudgetInfo.pct)}%` }}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium">
                <span>
                  Acumulado: {maskMoney(liveBudgetInfo.projected, currency)} /{' '}
                  {maskMoney(liveBudgetInfo.limit, currency)}
                </span>
                {liveBudgetInfo.excess > 0 && (
                  <span className="font-bold">
                    Excede por {maskMoney(liveBudgetInfo.excess, currency)}
                  </span>
                )}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Nota rápida (opcional)
            </label>
            <input
              type="text"
              maxLength={250}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalle adicional o referencia..."
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Etiquetas (opcional)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(new Set([...QUICK_TAGS, ...tags])).map((tag) => {
                const selected = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`h-8 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-300'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                maxLength={32}
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomTag();
                  }
                }}
                placeholder="Otra etiqueta..."
                className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
              <button
                type="button"
                onClick={handleAddCustomTag}
                className="h-10 rounded-xl border border-slate-200 px-3 text-xs font-bold text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400"
              >
                Agregar
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Comprobante en foto (opcional)
            </label>
            <input
              ref={receiptInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleReceiptSelected(file);
                e.target.value = '';
              }}
              className="hidden"
            />
            {receiptDataUrl ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-[#151F34]">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src={receiptDataUrl}
                    alt="Vista previa del comprobante"
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-700"
                  />
                  <div className="min-w-0 text-xs">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      Recibo adjunto
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Comprimido para respaldo rápido
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={scanningReceipt}
                    onClick={() => void scanReceiptWithAI(receiptDataUrl)}
                    className="inline-flex h-9 items-center gap-1 rounded-xl bg-indigo-600 px-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500"
                  >
                    {scanningReceipt ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ScanLine className="h-3.5 w-3.5" />
                    )}
                    <span>Analizar IA</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => receiptInputRef.current?.click()}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-200"
                  >
                    Cambiar
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptDataUrl(undefined)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
                    aria-label="Quitar foto"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={compressingReceipt}
                onClick={() => receiptInputRef.current?.click()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-300"
              >
                <Camera className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>
                  {compressingReceipt
                    ? 'Comprimiendo foto...'
                    : 'Adjuntar foto de recibo / factura'}
                </span>
              </button>
            )}
            {receiptError && (
              <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                {receiptError}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-600 sm:text-sm dark:text-slate-300">
            <input
              type="checkbox"
              checked={recurring}
              onChange={(e) => setRecurring(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span>Movimiento mensual recurrente</span>
          </label>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-12 rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-12 rounded-xl bg-indigo-600 px-6 text-sm font-bold text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              {isEdit ? 'Guardar Cambios' : 'Guardar Movimiento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const DataBackupModal: React.FC<{
  state: FinanceState;
  onImportState: (next: FinanceState) => void;
  onRestoreDemo: () => void;
  onClearAll: () => void;
  onClose: () => void;
}> = ({
  state,
  onImportState,
  onRestoreDemo,
  onClearAll,
  onClose,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState('');

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kaudal-respaldo-${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('Respaldo JSON descargado.');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setFeedback('El archivo de respaldo supera el límite permitido (10 MB).');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed && Array.isArray(parsed.loans) && Array.isArray(parsed.transactions)) {
          const cleanTransactions = parsed.transactions.map((tx: Record<string, unknown>) => ({
            ...tx,
            receiptDataUrl: sanitizeSafeImageDataUrl(tx?.receiptDataUrl),
          }));
          const cleanLoans = parsed.loans.map((loan: Record<string, unknown>) => ({
            ...loan,
            receiptDataUrl: sanitizeSafeImageDataUrl(loan?.receiptDataUrl),
            installments: Array.isArray(loan?.installments)
              ? loan.installments.map((inst: Record<string, unknown>) => ({
                  ...inst,
                  payments: Array.isArray(inst?.payments)
                    ? inst.payments.map((p: Record<string, unknown>) => ({
                        ...p,
                        receiptDataUrl: sanitizeSafeImageDataUrl(p?.receiptDataUrl),
                      }))
                    : [],
                }))
              : [],
          }));
          onImportState({
            ...parsed,
            transactions: cleanTransactions,
            loans: cleanLoans,
            subscriptions: Array.isArray(parsed.subscriptions)
              ? parsed.subscriptions
              : [],
          });
          setFeedback('Datos importados correctamente.');
        } else {
          setFeedback('El archivo no tiene un formato Kaudal válido.');
        }
      } catch {
        setFeedback('No se pudo leer el archivo JSON.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Respaldo y Reinicio de Datos
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Exporta o restaura tus cuentas, préstamos y movimientos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {feedback && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
              {feedback}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleExportJSON}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Exportar Respaldo JSON
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Upload className="h-4 w-4" />
              Importar Respaldo JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                onRestoreDemo();
                setFeedback('Datos de demostración restaurados.');
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restaurar Datos Ejemplo
            </button>
            <button
              type="button"
              onClick={() => {
                onClearAll();
                setFeedback('Espacio de trabajo reiniciado en cero.');
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Empezar Desde Cero
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
