import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import { CurrencyCode, PaymentReceiptData } from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import { formatCurrency, formatDateShort } from '../utils/financeMath';

interface PaymentReceiptModalProps {
  receipt: PaymentReceiptData;
  currency: CurrencyCode;
  onClose: () => void;
}

export const PaymentReceiptModal: React.FC<PaymentReceiptModalProps> = ({
  receipt,
  currency,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const { maskMoney } = usePrivacy();
  const isGranted = receipt.direction === 'granted';
  const displayCurrency = receipt.currency ?? currency;

  const receiptText = [
    `COMPROBANTE DE ${isGranted ? 'COBRO' : 'PAGO'} — KAUDAL`,
    `--------------------------------`,
    `Concepto: ${receipt.loanTitle}`,
    `Persona / Contraparte: ${receipt.counterparty}`,
    `Fecha: ${formatDateShort(receipt.paymentDate)}`,
    `Monto abonado: ${formatCurrency(receipt.amountPaid, displayCurrency)}`,
    `Saldo anterior: ${formatCurrency(receipt.previousBalance, displayCurrency)}`,
    `Saldo restante: ${
      receipt.isSettled || receipt.remainingBalance <= 0.01
        ? `${formatCurrency(0, displayCurrency)} (CANCELADO)`
        : formatCurrency(receipt.remainingBalance, displayCurrency)
    }`,
    `Total abonado acumulado: ${formatCurrency(receipt.totalPaidToDate, displayCurrency)} de ${formatCurrency(receipt.totalLoanAmount, displayCurrency)}`,
    receipt.accountName ? `Cuenta: ${receipt.accountName}` : '',
    receipt.note ? `Nota: ${receipt.note}` : '',
    `Ref: ${receipt.id}`,
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: `Comprobante ${receipt.loanTitle} — Kaudal`,
          text: receiptText,
        });
        return;
      } catch {
        // user cancelled or unsupported -> fallback to copy
      }
    }
    await handleCopy();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="no-print mb-4 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Recibo / Comprobante · {displayCurrency}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable Receipt Card */}
        <div className="rounded-3xl border border-slate-200/90 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-[#151F34]">
          <div className="flex flex-col items-center border-b border-dashed border-slate-300 pb-4 text-center dark:border-slate-700">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-sm">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
              {isGranted ? 'Comprobante de Cobro' : 'Comprobante de Pago'}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              {formatDateShort(receipt.paymentDate)} · Kaudal
            </p>
            <div className="mt-3 font-display text-3xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {maskMoney(receipt.amountPaid, displayCurrency)}
            </div>
            {receipt.isSettled && (
              <span className="mt-2 inline-flex items-center gap-1 rounded-xl bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                Deuda Cancelada
              </span>
            )}
          </div>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Concepto</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">
                {receipt.loanTitle}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {isGranted ? 'Deudor' : 'Acreedor'}
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-white">
                {receipt.counterparty}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                Saldo anterior
              </dt>
              <dd className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                {maskMoney(receipt.previousBalance, displayCurrency)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                Saldo restante
              </dt>
              <dd className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {receipt.isSettled || receipt.remainingBalance <= 0.01
                  ? maskMoney(0, displayCurrency)
                  : maskMoney(receipt.remainingBalance, displayCurrency)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">
                Total acumulado
              </dt>
              <dd className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                {maskMoney(receipt.totalPaidToDate, displayCurrency)} /{' '}
                {maskMoney(receipt.totalLoanAmount, displayCurrency)}
              </dd>
            </div>
            {receipt.accountName && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Cuenta</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {receipt.accountName}
                </dd>
              </div>
            )}
            {receipt.note && (
              <div className="border-t border-slate-200/80 pt-2 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Nota: {receipt.note}
              </div>
            )}
            {receipt.receiptDataUrl && (
              <div className="border-t border-slate-200/80 pt-3 dark:border-slate-700">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Foto del comprobante
                  </span>
                  <a
                    href={receipt.receiptDataUrl}
                    download={`comprobante-${receipt.id}.jpg`}
                    className="no-print inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Descargar</span>
                  </a>
                </div>
                <img
                  src={receipt.receiptDataUrl}
                  alt={`Foto del comprobante ${receipt.loanTitle}`}
                  referrerPolicy="no-referrer"
                  className="max-h-64 w-full rounded-2xl border border-slate-200 object-contain bg-white dark:border-slate-700 dark:bg-[#0E1525]"
                />
              </div>
            )}
          </dl>
        </div>

        <div className="no-print mt-5 grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex h-12 items-center justify-center gap-1.5 rounded-2xl bg-indigo-600 px-3 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 dark:bg-indigo-500"
          >
            <Share2 className="h-4 w-4" />
            <span>Compartir</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-12 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-500" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-12 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
          >
            <Printer className="h-4 w-4" />
            <span>Imprimir</span>
          </button>
        </div>
      </div>
    </div>
  );
};
