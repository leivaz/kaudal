import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Camera,
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  ExchangeRates,
  FinancialAccount,
  Loan,
  LoanDirection,
  LoanInstallment,
} from '../types/finance';
import {
  addPeriodToDate,
  convertCurrency,
  CURRENCY_META,
  formatCurrency,
  formatDateShort,
  getAccountCurrency,
  getLoanCurrency,
  getTodayISO,
  roundMoney,
  shiftDateISO,
} from '../utils/financeMath';
import { compressReceiptImage } from '../utils/imageCompress';

export interface NewLoanAccountImpact {
  recordInLedger: boolean;
  accountId?: string;
  movementDate: string;
}

interface NewLoanModalProps {
  currency: CurrencyCode;
  accounts?: FinancialAccount[];
  exchangeRates?: ExchangeRates;
  initialDirection?: LoanDirection;
  editingLoan?: Loan;
  onClose: () => void;
  onSave: (
    loan: Loan,
    isEdit: boolean,
    accountImpact?: NewLoanAccountImpact
  ) => void;
}

export const NewLoanModal: React.FC<NewLoanModalProps> = ({
  currency,
  accounts = [],
  exchangeRates,
  initialDirection = 'received',
  editingLoan,
  onClose,
  onSave,
}) => {
  const isEdit = Boolean(editingLoan);
  const today = getTodayISO();

  const existingInterest = useMemo(() => {
    if (!editingLoan) return 0;
    return roundMoney(
      editingLoan.installments.reduce((sum, i) => sum + i.interest, 0)
    );
  }, [editingLoan]);

  const existingDueDate = useMemo(() => {
    if (editingLoan) {
      return (
        editingLoan.installments[editingLoan.installments.length - 1]
          ?.dueDate ?? editingLoan.firstPaymentDate
      );
    }
    const [y, m, d] = today.split('-').map(Number);
    const next = new Date(y, m, d);
    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(next.getDate()).padStart(2, '0')}`;
  }, [editingLoan, today]);

  const [title, setTitle] = useState(editingLoan?.title ?? '');
  const [direction, setDirection] = useState<LoanDirection>(
    editingLoan?.direction ?? initialDirection
  );
  const [loanCurrency, setLoanCurrency] = useState<CurrencyCode>(
    editingLoan?.currency ?? currency
  );
  const [principal, setPrincipal] = useState(
    editingLoan ? String(editingLoan.principalAmount) : ''
  );
  const [interestAmount, setInterestAmount] = useState(
    editingLoan ? String(existingInterest) : '0'
  );
  const [dueDate, setDueDate] = useState(existingDueDate);
  const [paymentMode, setPaymentMode] = useState<'single' | 'installments'>(
    editingLoan && editingLoan.installments.length > 1 ? 'installments' : 'single'
  );
  const [termCountInput, setTermCountInput] = useState<string>(
    editingLoan && editingLoan.installments.length > 1
      ? String(editingLoan.installments.length)
      : '3'
  );
  const [frequency, setFrequency] = useState<'weekly' | 'biweekly' | 'monthly'>(
    editingLoan?.frequency ?? 'monthly'
  );
  const [notes, setNotes] = useState(editingLoan?.notes ?? '');
  const [phone, setPhone] = useState(editingLoan?.phone ?? '');
  const [tags, setTags] = useState<string[]>(editingLoan?.tags ?? []);
  const [recordInLedger, setRecordInLedger] = useState(!isEdit && accounts.length > 0);
  const [accountId, setAccountId] = useState<string>(() => {
    const initialCurr = editingLoan?.currency ?? currency;
    return (
      accounts.find((a) => getAccountCurrency(a, currency) === initialCurr)?.id ??
      accounts[0]?.id ??
      ''
    );
  });
  const [disbursementDate, setDisbursementDate] = useState(today);
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | undefined>(
    editingLoan?.receiptDataUrl
  );
  const [compressingReceipt, setCompressingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState('');

  const handleReceiptSelected = async (file: File) => {
    setReceiptError(null);
    setCompressingReceipt(true);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed);
    } catch (err) {
      setReceiptError(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen.'
      );
    } finally {
      setCompressingReceipt(false);
    }
  };

  const numericPrincipal = Math.max(0, parseFloat(principal) || 0);
  const numericInterest = Math.max(0, parseFloat(interestAmount) || 0);
  const totalAmount = roundMoney(numericPrincipal + numericInterest);
  const parsedTermCount = Math.min(
    60,
    Math.max(2, Math.floor(parseInt(termCountInput, 10) || 2))
  );

  const installmentPreview = useMemo(() => {
    if (paymentMode !== 'installments' || numericPrincipal <= 0) return null;
    const n = parsedTermCount;
    const perQuota = roundMoney(totalAmount / n);
    const lastDate = addPeriodToDate(dueDate || today, frequency, n - 1);
    return {
      count: n,
      perQuota,
      lastDate,
    };
  }, [paymentMode, numericPrincipal, parsedTermCount, totalAmount, dueDate, today, frequency]);

  const selectedAcc = accounts.find((a) => a.id === accountId);
  const selectedAccCurrency = getAccountCurrency(selectedAcc, currency);
  const impactAmountInAcc = useMemo(() => {
    if (!selectedAcc || numericPrincipal <= 0) return 0;
    return convertCurrency(
      numericPrincipal,
      loanCurrency,
      selectedAccCurrency,
      exchangeRates
    );
  }, [selectedAcc, numericPrincipal, loanCurrency, selectedAccCurrency, exchangeRates]);

  const projectedBalance = useMemo(() => {
    if (!selectedAcc) return 0;
    return roundMoney(
      selectedAcc.balance +
        (direction === 'granted' ? -impactAmountInAcc : impactAmountInAcc)
    );
  }, [selectedAcc, direction, impactAmountInAcc]);

  const alreadyPaid = useMemo(() => {
    if (!editingLoan) return 0;
    return roundMoney(
      editingLoan.installments.reduce((s, i) => s + i.paidAmount, 0)
    );
  }, [editingLoan]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const p = parseFloat(principal);
    const intr = parseFloat(interestAmount);

    if (!title.trim()) {
      setError('Ingresa el nombre del préstamo o deudor.');
      return;
    }
    if (!Number.isFinite(p) || p <= 0) {
      setError('La cantidad del préstamo debe ser mayor a cero.');
      return;
    }
    if (!Number.isFinite(intr) || intr < 0) {
      setError('El monto del interés no puede ser negativo.');
      return;
    }
    if (!dueDate) {
      setError('Selecciona la fecha de pago.');
      return;
    }

    const cleanName = title.trim().slice(0, 100);
    const cleanPrincipal = roundMoney(p);
    const cleanInterest = roundMoney(intr);
    const cleanTotal = roundMoney(cleanPrincipal + cleanInterest);
    const loanId = editingLoan?.id ?? `loan-${Date.now()}`;

    let nextInstallments: LoanInstallment[];

    if (editingLoan && editingLoan.installments.length > 1) {
      const count = editingLoan.installments.length;
      const oldPrincipalSum = editingLoan.installments.reduce(
        (s, i) => s + i.principal,
        0
      );
      const oldInterestSum = editingLoan.installments.reduce(
        (s, i) => s + i.interest,
        0
      );
      let accP = 0;
      let accI = 0;

      nextInstallments = editingLoan.installments.map((inst, idx) => {
        const isLast = idx === count - 1;
        const nextP = isLast
          ? roundMoney(Math.max(0, cleanPrincipal - accP))
          : oldPrincipalSum > 0
          ? roundMoney((inst.principal / oldPrincipalSum) * cleanPrincipal)
          : roundMoney(cleanPrincipal / count);
        const nextI = isLast
          ? roundMoney(Math.max(0, cleanInterest - accI))
          : oldInterestSum > 0
          ? roundMoney((inst.interest / oldInterestSum) * cleanInterest)
          : roundMoney(cleanInterest / count);
        accP += nextP;
        accI += nextI;
        const nextTotal = roundMoney(nextP + nextI);
        const nextPaid = roundMoney(Math.min(inst.paidAmount, nextTotal));
        const nextStatus: LoanInstallment['status'] =
          nextPaid >= nextTotal - 0.01
            ? 'paid'
            : nextPaid > 0
            ? 'partial'
            : 'pending';

        return {
          ...inst,
          dueDate: isLast ? dueDate : inst.dueDate,
          principal: nextP,
          interest: nextI,
          totalAmount: nextTotal,
          paidAmount: nextPaid,
          status: nextStatus,
          payments: Array.isArray(inst.payments) ? inst.payments : [],
        };
      });
    } else if (!isEdit && paymentMode === 'installments') {
      const count = parsedTermCount;
      const baseP = roundMoney(cleanPrincipal / count);
      const baseI = roundMoney(cleanInterest / count);
      let accP = 0;
      let accI = 0;
      let remBalance = cleanPrincipal;

      nextInstallments = Array.from({ length: count }, (_, idx) => {
        const isLast = idx === count - 1;
        const instP = isLast
          ? roundMoney(Math.max(0, cleanPrincipal - accP))
          : baseP;
        const instI = isLast
          ? roundMoney(Math.max(0, cleanInterest - accI))
          : baseI;
        accP = roundMoney(accP + instP);
        accI = roundMoney(accI + instI);
        remBalance = Math.max(0, roundMoney(remBalance - instP));

        return {
          id: `${loanId}-inst-${idx + 1}`,
          installmentNumber: idx + 1,
          dueDate: addPeriodToDate(dueDate, frequency, idx),
          principal: instP,
          interest: instI,
          totalAmount: roundMoney(instP + instI),
          paidAmount: 0,
          remainingBalanceAfter: isLast ? 0 : remBalance,
          status: 'pending',
          payments: [],
        };
      });
    } else {
      const existingInst = editingLoan?.installments[0];
      const preservedPaid = existingInst
        ? roundMoney(Math.min(existingInst.paidAmount, cleanTotal))
        : 0;
      const nextStatus: LoanInstallment['status'] =
        preservedPaid >= cleanTotal - 0.01
          ? 'paid'
          : preservedPaid > 0
          ? 'partial'
          : 'pending';

      const singleEntry: LoanInstallment = {
        id: existingInst?.id ?? `${loanId}-inst-1`,
        installmentNumber: 1,
        dueDate,
        principal: cleanPrincipal,
        interest: cleanInterest,
        totalAmount: cleanTotal,
        paidAmount: preservedPaid,
        ...(existingInst?.paidDate ? { paidDate: existingInst.paidDate } : {}),
        remainingBalanceAfter: 0,
        status: nextStatus,
        payments: Array.isArray(existingInst?.payments)
          ? existingInst.payments
          : [],
      };
      nextInstallments = [singleEntry];
    }

    onSave(
      {
        id: loanId,
        title: cleanName,
        counterparty: cleanName,
        direction,
        principalAmount: cleanPrincipal,
        annualInterestRate: editingLoan?.annualInterestRate ?? 0,
        termCount: nextInstallments.length,
        frequency:
          !isEdit && paymentMode === 'installments'
            ? frequency
            : editingLoan?.frequency ?? 'monthly',
        amortizationType: editingLoan?.amortizationType ?? 'simple',
        startDate: editingLoan?.startDate ?? (disbursementDate || today),
        firstPaymentDate:
          editingLoan && editingLoan.installments.length > 1
            ? editingLoan.firstPaymentDate
            : dueDate,
        graceDays: editingLoan?.graceDays ?? 0,
        category:
          direction === 'received' ? 'Pago de Préstamos' : 'Préstamos Otorgados',
        currency: loanCurrency,
        notes: notes.trim() ? notes.trim().slice(0, 250) : undefined,
        phone: phone.trim() ? phone.trim().slice(0, 32) : undefined,
        tags: tags.length > 0 ? tags : undefined,
        receiptDataUrl: receiptDataUrl || undefined,
        installments: nextInstallments,
        extraPrepaymentsTotal: editingLoan?.extraPrepaymentsTotal ?? 0,
      },
      isEdit,
      !isEdit
        ? {
            recordInLedger: Boolean(recordInLedger && accountId),
            accountId: recordInLedger && accountId ? accountId : undefined,
            movementDate: disbursementDate || today,
          }
        : undefined
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              {isEdit ? <Pencil className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
            </span>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {isEdit ? 'Editar Préstamo / Cobro' : 'Registrar Préstamo'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {isEdit
                  ? 'Actualiza los datos manteniendo los abonos ya registrados.'
                  : 'Agrega nombre, cantidad, monto del interés y cuándo pagar.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Direction segmented control */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Tipo de registro
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1.5 dark:bg-[#151F34]">
              <button
                type="button"
                onClick={() => setDirection('received')}
                className={`h-11 rounded-xl px-3 text-xs font-bold transition-colors sm:text-sm ${
                  direction === 'received'
                    ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Por pagar (Debo)
              </button>
              <button
                type="button"
                onClick={() => setDirection('granted')}
                className={`h-11 rounded-xl px-3 text-xs font-bold transition-colors sm:text-sm ${
                  direction === 'granted'
                    ? 'bg-emerald-600 text-white shadow-sm dark:bg-emerald-500'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Por cobrar (Me deben)
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Nombre del préstamo o persona
            </label>
            <input
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. John / Proyecto / Préstamo"
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Cantidad ({loanCurrency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
                placeholder="1000.00"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Interés ({loanCurrency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={interestAmount}
                onChange={(e) => setInterestAmount(e.target.value)}
                placeholder="0.00"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Moneda
              </label>
              <select
                value={loanCurrency}
                onChange={(e) => setLoanCurrency(e.target.value as CurrencyCode)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              >
                {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                  <option key={code} value={code}>
                    {CURRENCY_META[code].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!isEdit && (
            <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                  Modalidad de cobro / pago
                </label>
                <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-[#0E1525]">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('single')}
                    className={`h-8 rounded-lg px-3 text-xs font-bold transition-colors ${
                      paymentMode === 'single'
                        ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Pago único
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('installments')}
                    className={`h-8 rounded-lg px-3 text-xs font-bold transition-colors ${
                      paymentMode === 'installments'
                        ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    En cuotas
                  </button>
                </div>
              </div>

              {paymentMode === 'installments' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Cantidad de cuotas (2–60)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={2}
                        max={60}
                        value={termCountInput}
                        onChange={(e) => setTermCountInput(e.target.value)}
                        className="h-10 w-20 rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm font-bold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                      />
                      <div className="flex flex-1 items-center gap-1">
                        {['2', '3', '6', '12'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setTermCountInput(preset)}
                            className={`h-9 flex-1 rounded-lg border font-mono text-xs font-bold transition-colors ${
                              termCountInput === preset
                                ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-300'
                                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-300'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Frecuencia
                    </label>
                    <select
                      value={frequency}
                      onChange={(e) =>
                        setFrequency(
                          e.target.value as 'weekly' | 'biweekly' | 'monthly'
                        )
                      }
                      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    >
                      <option value="weekly">Semanal</option>
                      <option value="biweekly">Quincenal</option>
                      <option value="monthly">Mensual</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                {!isEdit && paymentMode === 'installments'
                  ? direction === 'received'
                    ? 'Primera fecha de pago'
                    : 'Primera fecha de cobro'
                  : direction === 'received'
                  ? 'Cuándo pagar'
                  : 'Cuándo cobrar'}
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Nota (opcional)
              </label>
              <input
                type="text"
                maxLength={250}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Pago en cuotas acordadas"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                WhatsApp / Teléfono (opcional)
              </label>
              <input
                type="tel"
                maxLength={32}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ej. +51 999 888 777"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Etiquetas (opcional)
              </label>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {['Urgente', 'Con interés', 'Negocio', 'Personal'].map((t) => {
                  const active = tags.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        setTags((prev) =>
                          prev.includes(t)
                            ? prev.filter((x) => x !== t)
                            : [...prev, t]
                        )
                      }
                      className={`h-9 rounded-xl px-3 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                          : 'border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-300'
                      }`}
                    >
                      #{t}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Foto de recibo o comprobante (opcional)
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
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-[#151F34]">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src={receiptDataUrl}
                    alt="Foto del recibo del préstamo"
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-slate-700"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Recibo adjunto
                    </div>
                    <button
                      type="button"
                      disabled={compressingReceipt}
                      onClick={() => receiptInputRef.current?.click()}
                      className="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      {compressingReceipt ? 'Procesando...' : 'Cambiar foto'}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptDataUrl(undefined)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
                  aria-label="Quitar foto"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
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
                    : 'Adjuntar foto de recibo o comprobante'}
                </span>
              </button>
            )}
            {receiptError && (
              <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                {receiptError}
              </p>
            )}
          </div>

          {!isEdit && accounts.length > 0 && (
            <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-800 sm:text-sm dark:text-slate-100">
                <input
                  type="checkbox"
                  checked={recordInLedger}
                  onChange={(e) => setRecordInLedger(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <span>
                  {direction === 'granted'
                    ? 'Debitar de una cuenta y agregar movimiento al historial'
                    : 'Acreditar a una cuenta y agregar movimiento al historial'}
                </span>
              </label>

              {recordInLedger && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-7">
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {direction === 'granted'
                        ? 'Cuenta de origen (de donde sale)'
                        : 'Cuenta destino (donde ingresa)'}
                    </label>
                    <select
                      value={accountId}
                      onChange={(e) => setAccountId(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                    >
                      {accounts.map((acc) => {
                        const accCurr = getAccountCurrency(acc, currency);
                        return (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ({formatCurrency(acc.balance, accCurr)})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Fecha del movimiento
                    </label>
                    <input
                      type="date"
                      value={disbursementDate}
                      onChange={(e) => setDisbursementDate(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                      required
                    />
                  </div>

                  {selectedAcc && numericPrincipal > 0 && (
                    <div className="sm:col-span-12 space-y-1 rounded-xl bg-white/80 px-3 py-2 text-xs dark:bg-[#0E1525]">
                      {selectedAccCurrency !== loanCurrency && (
                        <div className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                          Conversión a {selectedAcc.name} ({selectedAccCurrency}):{' '}
                          {formatCurrency(impactAmountInAcc, selectedAccCurrency)}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                        <span>Nuevo saldo en {selectedAcc.name}:</span>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            projectedBalance < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {formatCurrency(selectedAcc.balance, selectedAccCurrency)} →{' '}
                          {formatCurrency(projectedBalance, selectedAccCurrency)}
                        </span>
                      </div>
                      {direction === 'granted' && projectedBalance < 0 && (
                        <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                          Aviso: el saldo de esta cuenta quedará en negativo.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {numericPrincipal > 0 && (
            <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3.5 dark:border-slate-800 dark:bg-[#151F34]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-500 sm:text-sm dark:text-slate-400">
                    {direction === 'received' ? 'Total a pagar' : 'Total a cobrar'} ·{' '}
                    {formatDateShort(dueDate)}
                  </div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {formatCurrency(numericPrincipal, loanCurrency)} +{' '}
                    {formatCurrency(numericInterest, loanCurrency)} interés
                    {isEdit && alreadyPaid > 0
                      ? ` · Abonado ${formatCurrency(alreadyPaid, loanCurrency)}`
                      : ''}
                  </div>
                </div>
                <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(totalAmount, loanCurrency)}
                </div>
              </div>

              {!isEdit && installmentPreview && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-xs dark:border-slate-700/70">
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                    Plan: {installmentPreview.count} cuotas{' '}
                    {frequency === 'weekly'
                      ? 'semanales'
                      : frequency === 'biweekly'
                      ? 'quincenales'
                      : 'mensuales'}{' '}
                    de ~{formatCurrency(installmentPreview.perQuota, loanCurrency)}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Última: {formatDateShort(installmentPreview.lastDate)}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-12 rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={compressingReceipt}
              className="h-12 rounded-xl bg-indigo-600 px-6 text-sm font-bold text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              {isEdit ? 'Guardar Cambios' : 'Guardar Préstamo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface RecordLoanPaymentModalProps {
  loan: Loan;
  installment: LoanInstallment;
  accounts: FinancialAccount[];
  currency: CurrencyCode;
  exchangeRates?: ExchangeRates;
  onClose: () => void;
  onConfirm: (params: {
    loanId: string;
    installmentId: string;
    amount: number;
    paymentDate: string;
    applyExtraToPrincipal: boolean;
    recordInLedger: boolean;
    accountId?: string;
    note?: string;
    receiptDataUrl?: string;
  }) => void;
}

export const RecordLoanPaymentModal: React.FC<RecordLoanPaymentModalProps> = ({
  loan,
  installment,
  accounts,
  currency,
  exchangeRates,
  onClose,
  onConfirm,
}) => {
  const loanCurrency = getLoanCurrency(loan, currency);
  const totalLoanPending = useMemo(
    () =>
      roundMoney(
        loan.installments.reduce(
          (sum, inst) => sum + Math.max(0, inst.totalAmount - inst.paidAmount),
          0
        )
      ),
    [loan.installments]
  );

  const halfPending = roundMoney(totalLoanPending / 2);
  const quarterPending = roundMoney(totalLoanPending / 4);

  const [amount, setAmount] = useState(String(totalLoanPending));
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [note, setNote] = useState('');
  const [recordInLedger, setRecordInLedger] = useState(true);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | undefined>(
    undefined
  );
  const [compressingReceipt, setCompressingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  const numericAmount = parseFloat(amount) || 0;
  const remainingAfter = Math.max(
    0,
    roundMoney(totalLoanPending - numericAmount)
  );
  const extraOverpayment = Math.max(
    0,
    roundMoney(numericAmount - totalLoanPending)
  );
  const selectedAcc = accounts.find((a) => a.id === accountId);
  const selectedAccCurrency = getAccountCurrency(selectedAcc, currency);
  const convertedToAccount =
    selectedAcc && selectedAccCurrency !== loanCurrency
      ? convertCurrency(numericAmount, loanCurrency, selectedAccCurrency, exchangeRates)
      : null;

  const handleReceiptSelected = async (file: File) => {
    setReceiptError(null);
    setCompressingReceipt(true);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed);
    } catch (err) {
      setReceiptError(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen.'
      );
    } finally {
      setCompressingReceipt(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericAmount <= 0) return;
    onConfirm({
      loanId: loan.id,
      installmentId: installment.id,
      amount: roundMoney(numericAmount),
      paymentDate,
      applyExtraToPrincipal: false,
      recordInLedger,
      accountId: recordInLedger && accountId ? accountId : undefined,
      note: note.trim() ? note.trim().slice(0, 140) : undefined,
      receiptDataUrl: receiptDataUrl || undefined,
    });
  };

  const isGranted = loan.direction === 'granted';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span
              className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                isGranted
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
              }`}
            >
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                {isGranted ? 'Registrar Cobro / Abono' : 'Registrar Pago / Abono'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {loan.title} · Vence {formatDateShort(installment.dueDate)}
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
          <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-[#151F34]">
            <span className="text-xs font-semibold text-slate-600 sm:text-sm dark:text-slate-300">
              Saldo pendiente actual
            </span>
            <span className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(totalLoanPending, loanCurrency)}
            </span>
          </div>

          {/* Quick-fill partial / half payment buttons */}
          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Atajos de abono por cuota:
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setAmount(String(quarterPending))}
                className={`h-11 rounded-xl border text-xs font-bold transition-colors sm:text-sm ${
                  Math.abs(numericAmount - quarterPending) < 0.05
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200'
                }`}
              >
                25%
              </button>
              <button
                type="button"
                onClick={() => setAmount(String(halfPending))}
                className={`h-11 rounded-xl border text-xs font-bold transition-colors sm:text-sm ${
                  Math.abs(numericAmount - halfPending) < 0.05
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200'
                }`}
              >
                Mitad (50%)
              </button>
              <button
                type="button"
                onClick={() => setAmount(String(totalLoanPending))}
                className={`h-11 rounded-xl border text-xs font-bold transition-colors sm:text-sm ${
                  Math.abs(numericAmount - totalLoanPending) < 0.05
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-400 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200'
                }`}
              >
                Liquidar 100%
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Monto a {isGranted ? 'cobrar' : 'pagar'} ({loanCurrency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-lg font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                required
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Puedes ingresar un monto mayor al saldo como interés extra.
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                Fecha del abono
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-base text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              <FileText className="h-3.5 w-3.5 text-slate-400" />
              <span>Nota del abono (opcional)</span>
            </label>
            <input
              type="text"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Pagó la mitad en efectivo · Cuota 1"
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
            />
          </div>

          {accounts.length > 0 && recordInLedger && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
                {isGranted ? 'Cuenta donde ingresa' : 'Cuenta de origen'}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base font-medium text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              >
                {accounts.map((acc) => {
                  const accCurr = getAccountCurrency(acc, currency);
                  return (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatCurrency(acc.balance, accCurr)})
                    </option>
                  );
                })}
              </select>
              {convertedToAccount !== null && selectedAcc && (
                <p className="mt-1.5 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  Conversión a {selectedAcc.name} ({selectedAccCurrency}):{' '}
                  {formatCurrency(convertedToAccount, selectedAccCurrency)}
                </p>
              )}
            </div>
          )}

          {extraOverpayment > 0.01 ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
              <span>Excedente como interés extra:</span>
              <span className="font-mono text-sm tabular-nums">
                +{formatCurrency(extraOverpayment, loanCurrency)} · Cancelado
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-xl bg-indigo-50/70 px-4 py-2.5 text-xs font-semibold text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300">
              <span>Saldo restante tras este abono:</span>
              <span className="font-mono text-sm font-bold tabular-nums">
                {remainingAfter <= 0.01
                  ? `${formatCurrency(0, loanCurrency)} (Cancelado)`
                  : formatCurrency(remainingAfter, loanCurrency)}
              </span>
            </div>
          )}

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
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-[#151F34]">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src={receiptDataUrl}
                    alt="Foto del comprobante"
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 shrink-0 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Comprobante adjunto
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptDataUrl(undefined)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
                  aria-label="Quitar foto"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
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
                    : 'Adjuntar foto de transferencia o recibo'}
                </span>
              </button>
            )}
            {receiptError && (
              <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                {receiptError}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={recordInLedger}
              onChange={(e) => setRecordInLedger(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span>
              Actualizar saldo de cuenta y registrar en movimientos (
              {isGranted ? 'Ingreso' : 'Gasto'})
            </span>
          </label>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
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
              Confirmar {isGranted ? 'Cobro' : 'Pago'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface PostponeLoanModalProps {
  loan: Loan;
  installment?: LoanInstallment;
  currency: CurrencyCode;
  onClose: () => void;
  onConfirm: (params: {
    loanId: string;
    installmentId?: string;
    targetDueDate: string;
    mode: 'single' | 'all_unpaid';
    reason?: string;
  }) => void;
}

export const PostponeLoanModal: React.FC<PostponeLoanModalProps> = ({
  loan,
  installment,
  currency,
  onClose,
  onConfirm,
}) => {
  const unpaid = useMemo(
    () => loan.installments.filter((i) => i.status !== 'paid'),
    [loan.installments]
  );
  const targetInst = installment ?? unpaid[0];
  const baseDueDate = targetInst?.dueDate ?? loan.firstPaymentDate;
  const loanCurrency = getLoanCurrency(loan, currency);

  const [targetDueDate, setTargetDueDate] = useState(() =>
    shiftDateISO(baseDueDate, 7)
  );
  const [mode, setMode] = useState<'single' | 'all_unpaid'>(
    unpaid.length > 1 ? 'all_unpaid' : 'single'
  );
  const [reason, setReason] = useState('');

  const isGranted = loan.direction === 'granted';
  const amountDue = targetInst
    ? roundMoney(Math.max(0, targetInst.totalAmount - targetInst.paidAmount))
    : 0;

  const handleQuickShift = (kind: '7d' | '15d' | '1m') => {
    if (kind === '7d') setTargetDueDate(shiftDateISO(baseDueDate, 7));
    else if (kind === '15d') setTargetDueDate(shiftDateISO(baseDueDate, 15));
    else setTargetDueDate(addPeriodToDate(baseDueDate, 'monthly', 1));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetDueDate) return;
    onConfirm({
      loanId: loan.id,
      installmentId: targetInst?.id,
      targetDueDate,
      mode: unpaid.length > 1 ? mode : 'single',
      reason: reason.trim() ? reason.trim().slice(0, 120) : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
              <CalendarClock className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {isGranted ? 'Posponer fecha de cobro' : 'Posponer fecha de pago'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {loan.title} · {loan.counterparty}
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
          <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#151F34]">
            <div>
              <div className="text-slate-500 dark:text-slate-400">
                Fecha actual {targetInst ? `(Cuota #${targetInst.installmentNumber})` : ''}
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
                {formatDateShort(baseDueDate)}
              </div>
            </div>
            {amountDue > 0 && (
              <div className="text-right">
                <div className="text-slate-500 dark:text-slate-400">Monto</div>
                <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(amountDue, loanCurrency)}
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Prórroga rápida desde la fecha actual:
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleQuickShift('7d')}
                className={`h-11 rounded-xl border text-xs font-bold transition-colors ${
                  targetDueDate === shiftDateISO(baseDueDate, 7)
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200'
                }`}
              >
                +7 días
              </button>
              <button
                type="button"
                onClick={() => handleQuickShift('15d')}
                className={`h-11 rounded-xl border text-xs font-bold transition-colors ${
                  targetDueDate === shiftDateISO(baseDueDate, 15)
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200'
                }`}
              >
                +15 días
              </button>
              <button
                type="button"
                onClick={() => handleQuickShift('1m')}
                className={`h-11 rounded-xl border text-xs font-bold transition-colors ${
                  targetDueDate === addPeriodToDate(baseDueDate, 'monthly', 1)
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200'
                }`}
              >
                +1 mes
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Nueva fecha de vencimiento
            </label>
            <input
              type="date"
              value={targetDueDate}
              onChange={(e) => setTargetDueDate(e.target.value)}
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              required
            />
          </div>

          {unpaid.length > 1 && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Alcance del aplazamiento ({unpaid.length} cuotas pendientes)
              </label>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-[#151F34]">
                <button
                  type="button"
                  onClick={() => setMode('single')}
                  className={`h-10 rounded-lg px-2 text-xs font-bold transition-colors ${
                    mode === 'single'
                      ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Solo esta cuota
                </button>
                <button
                  type="button"
                  onClick={() => setMode('all_unpaid')}
                  className={`h-10 rounded-lg px-2 text-xs font-bold transition-colors ${
                    mode === 'all_unpaid'
                      ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Correr todas las pendientes
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 sm:text-sm dark:text-slate-300">
              Motivo / acuerdo (opcional)
            </label>
            <input
              type="text"
              maxLength={120}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isGranted
                  ? 'Ej. Pidió prórroga hasta fin de mes'
                  : 'Ej. Reprogramado para quincena'
              }
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-amber-50/80 px-4 py-3 text-xs font-semibold text-amber-800 dark:bg-amber-950/35 dark:text-amber-200">
            <span>Nueva fecha programada:</span>
            <span className="font-mono text-sm font-bold">
              {formatDateShort(targetDueDate)}
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-12 rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-12 rounded-xl bg-amber-600 px-6 text-sm font-bold text-white shadow-sm hover:bg-amber-700 dark:bg-amber-500"
            >
              Confirmar Prórroga
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
