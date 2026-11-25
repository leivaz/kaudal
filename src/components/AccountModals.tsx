import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Landmark,
  PiggyBank,
  Scale,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  AccountType,
  CurrencyCode,
  ExchangeRates,
  FinancialAccount,
} from '../types/finance';
import {
  convertCurrency,
  CURRENCY_META,
  formatCurrency,
  getAccountCurrency,
  getTodayISO,
  roundMoney,
} from '../utils/financeMath';

const ACCOUNT_TYPE_OPTIONS: {
  value: AccountType;
  label: string;
  color: string;
}[] = [
  { value: 'bank', label: 'Cuenta Bancaria', color: '#2563EB' },
  { value: 'savings', label: 'Cuenta de Ahorros', color: '#0D9488' },
  { value: 'cash', label: 'Efectivo en Caja', color: '#D97706' },
  { value: 'wallet', label: 'Billetera Digital', color: '#4F46E5' },
];

export const AccountModal: React.FC<{
  currency: CurrencyCode;
  editingAccount?: FinancialAccount | null;
  onSave: (account: FinancialAccount) => void;
  onDelete?: (accountId: string) => void;
  onClose: () => void;
}> = ({ currency, editingAccount, onSave, onDelete, onClose }) => {
  const [name, setName] = useState(editingAccount?.name ?? '');
  const [type, setType] = useState<AccountType>(editingAccount?.type ?? 'bank');
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>(
    editingAccount?.currency ?? currency
  );
  const [balance, setBalance] = useState(
    editingAccount ? String(editingAccount.balance) : ''
  );
  const [institution, setInstitution] = useState(
    editingAccount?.institution ?? ''
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(balance);
    if (!name.trim() || !Number.isFinite(num)) return;

    const meta =
      ACCOUNT_TYPE_OPTIONS.find((o) => o.value === type) ??
      ACCOUNT_TYPE_OPTIONS[0];

    onSave({
      id: editingAccount?.id ?? `acc-${Date.now()}`,
      name: name.trim(),
      type,
      balance: num,
      initialBalance: editingAccount?.initialBalance ?? num,
      institution: institution.trim() || undefined,
      accentColor: editingAccount?.accentColor ?? meta.color,
      active: editingAccount?.active ?? true,
      currency: accCurrency,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {editingAccount ? 'Editar Cuenta o Saldo' : 'Nueva Cuenta / Efectivo'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {ACCOUNT_TYPE_OPTIONS.map((opt) => {
              const Icon =
                opt.value === 'cash'
                  ? Wallet
                  : opt.value === 'savings'
                  ? PiggyBank
                  : Landmark;
              const active = type === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setType(opt.value)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Nombre de la Cuenta
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  type === 'cash'
                    ? 'Ej. Efectivo Billetera / Caja Chica'
                    : 'Ej. Cuenta Nómina / Reserva'
                }
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Moneda
              </label>
              <select
                value={accCurrency}
                onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                  <option key={code} value={code}>
                    {CURRENCY_META[code].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Saldo Actual ({accCurrency})
              </label>
              <input
                type="number"
                step="0.01"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                placeholder="0.00"
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Banco / Ubicación
              </label>
              <input
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder={type === 'cash' ? 'Caja física' : 'Ej. BBVA / Chase'}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
            {editingAccount && onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(editingAccount.id)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Eliminar</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-11 rounded-xl border border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-11 rounded-xl bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700"
              >
                Guardar
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export interface TransferPayload {
  fromId: string;
  toId: string;
  amount: number;
  convertedAmount: number;
  date: string;
  note?: string;
}

export const TransferAccountsModal: React.FC<{
  accounts: FinancialAccount[];
  currency: CurrencyCode;
  exchangeRates?: ExchangeRates;
  onTransfer: (payload: TransferPayload) => void;
  onClose: () => void;
}> = ({ accounts, currency, exchangeRates, onTransfer, onClose }) => {
  const [fromId, setFromId] = useState(accounts[0]?.id ?? '');
  const [toId, setToId] = useState(accounts[1]?.id ?? accounts[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [customTargetAmt, setCustomTargetAmt] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [note, setNote] = useState('');

  const fromAcc = accounts.find((a) => a.id === fromId);
  const toAcc = accounts.find((a) => a.id === toId);
  const fromCurr = getAccountCurrency(fromAcc, currency);
  const toCurr = getAccountCurrency(toAcc, currency);
  const isCrossCurrency = Boolean(fromAcc && toAcc && fromCurr !== toCurr);

  const numericAmount = parseFloat(amount) || 0;
  const autoConverted = useMemo(
    () =>
      numericAmount > 0
        ? convertCurrency(numericAmount, fromCurr, toCurr, exchangeRates)
        : 0,
    [numericAmount, fromCurr, toCurr, exchangeRates]
  );

  const effectiveTargetAmt = isCrossCurrency
    ? parseFloat(customTargetAmt) > 0
      ? parseFloat(customTargetAmt)
      : autoConverted
    : numericAmount;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !fromId ||
      !toId ||
      fromId === toId ||
      !Number.isFinite(numericAmount) ||
      numericAmount <= 0 ||
      effectiveTargetAmt <= 0
    ) {
      return;
    }
    onTransfer({
      fromId,
      toId,
      amount: Math.round(numericAmount * 100) / 100,
      convertedAmount: Math.round(effectiveTargetAmt * 100) / 100,
      date: date || getTodayISO(),
      note: note.trim() ? note.trim().slice(0, 140) : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4 text-blue-600" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Mover Saldo entre Cuentas
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Cuenta Origen
            </label>
            <select
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatCurrency(a.balance, getAccountCurrency(a, currency))})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Cuenta Destino
            </label>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatCurrency(a.balance, getAccountCurrency(a, currency))})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Monto saliente ({fromCurr})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm font-bold tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Fecha
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                required
              />
            </div>
          </div>

          {isCrossCurrency && (
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/30">
              <div className="flex items-center justify-between text-xs font-semibold text-indigo-800 dark:text-indigo-200">
                <span>Conversión a cuenta destino ({toCurr})</span>
                <span className="font-mono">
                  Sugerido: {formatCurrency(autoConverted, toCurr)}
                </span>
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={customTargetAmt}
                onChange={(e) => setCustomTargetAmt(e.target.value)}
                placeholder={autoConverted > 0 ? String(autoConverted) : '0.00'}
                className="mt-2 h-10 w-full rounded-lg border border-indigo-200 bg-white px-3 font-mono text-sm font-bold tabular-nums text-slate-900 dark:border-indigo-800 dark:bg-[#0E1525] dark:text-white"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Nota (opcional)
            </label>
            <input
              type="text"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Fondeo para ahorros o cambio de divisa"
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <p className="text-[11px] text-slate-400">
            Se registra en el historial sin afectar tus totales reales de ingresos ni gastos.
          </p>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-xl border border-slate-200 px-4 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!fromId || !toId || fromId === toId}
              className="h-11 rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Transferir
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const ReconcileAccountModal: React.FC<{
  account: FinancialAccount;
  baseCurrency: CurrencyCode;
  onConfirm: (payload: {
    account: FinancialAccount;
    realBalance: number;
    createAdjustmentTx: boolean;
    note?: string;
  }) => void;
  onClose: () => void;
}> = ({ account, baseCurrency, onConfirm, onClose }) => {
  const accCurrency = getAccountCurrency(account, baseCurrency);
  const [realBalanceInput, setRealBalanceInput] = useState(
    String(account.balance)
  );
  const [createAdjustmentTx, setCreateAdjustmentTx] = useState(true);
  const [note, setNote] = useState('');

  const parsedReal = parseFloat(realBalanceInput);
  const hasValidNum = Number.isFinite(parsedReal);
  const realRounded = hasValidNum ? roundMoney(parsedReal) : account.balance;
  const diff = roundMoney(realRounded - account.balance);
  const hasDiff = Math.abs(diff) >= 0.01;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasValidNum) return;
    onConfirm({
      account,
      realBalance: realRounded,
      createAdjustmentTx: hasDiff && createAdjustmentTx,
      note: note.trim() ? note.trim().slice(0, 140) : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3.5 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Scale className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Arqueo: Cuadrar saldo real
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {account.name} · {accCurrency}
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
          <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-[#151F34]">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Saldo actual en Kaudal
            </span>
            <span className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(account.balance, accCurrency)}
            </span>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Saldo real observado ({accCurrency})
            </label>
            <input
              type="number"
              step="0.01"
              value={realBalanceInput}
              onChange={(e) => setRealBalanceInput(e.target.value)}
              autoFocus
              required
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-lg font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
            />
          </div>

          {hasValidNum && (
            <div
              className={`rounded-2xl border px-4 py-3 text-xs ${
                !hasDiff
                  ? 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#151F34] dark:text-slate-300'
                  : diff > 0
                  ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50/80 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/35 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>
                  {!hasDiff
                    ? 'Tu cuenta ya está cuadrada'
                    : diff > 0
                    ? 'Sobrante detectado (Ingreso de ajuste)'
                    : 'Faltante detectado (Gasto de ajuste)'}
                </span>
                <span className="font-mono text-sm tabular-nums">
                  {diff > 0 ? '+' : ''}
                  {formatCurrency(diff, accCurrency)}
                </span>
              </div>
            </div>
          )}

          {hasDiff && (
            <>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 text-xs dark:border-slate-800 dark:bg-[#151F34]/60">
                <input
                  type="checkbox"
                  checked={createAdjustmentTx}
                  onChange={(e) => setCreateAdjustmentTx(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-indigo-600"
                />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Registrar movimiento de ajuste en historial
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Creará un {diff > 0 ? 'ingreso' : 'gasto'} por{' '}
                    {formatCurrency(Math.abs(diff), accCurrency)} para mantener trazabilidad.
                  </div>
                </div>
              </label>

              {createAdjustmentTx && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Motivo del ajuste (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Ej. Conteo de efectivo / Comisión no registrada"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                  />
                </div>
              )}
            </>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!hasValidNum}
              className="h-11 rounded-xl bg-indigo-600 px-5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500"
            >
              Confirmar arqueo
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
