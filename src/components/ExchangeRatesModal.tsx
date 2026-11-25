import React, { useState } from 'react';
import { Coins, RotateCcw, X } from 'lucide-react';
import { CurrencyCode, ExchangeRates } from '../types/finance';
import {
  CURRENCY_META,
  DEFAULT_EXCHANGE_RATES,
  convertCurrency,
  formatCurrency,
  getExchangeRatesMap,
} from '../utils/financeMath';

interface ExchangeRatesModalProps {
  baseCurrency: CurrencyCode;
  exchangeRates?: ExchangeRates;
  onSave: (rates: ExchangeRates) => void;
  onClose: () => void;
}

const EDITABLE_CODES: CurrencyCode[] = ['NIO'];

export const ExchangeRatesModal: React.FC<ExchangeRatesModalProps> = ({
  baseCurrency,
  exchangeRates,
  onSave,
  onClose,
}) => {
  const initial = getExchangeRatesMap(exchangeRates);
  const [inputs, setInputs] = useState<Record<CurrencyCode, string>>({
    USD: '1',
    NIO: String(initial.NIO),
  });
  const [error, setError] = useState('');

  const handleReset = () => {
    setInputs({
      USD: '1',
      NIO: String(DEFAULT_EXCHANGE_RATES.NIO),
    });
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const out: ExchangeRates = { USD: 1 };
    for (const code of EDITABLE_CODES) {
      const n = parseFloat(inputs[code]);
      if (!Number.isFinite(n) || n <= 0) {
        setError(`La tasa para ${code} debe ser mayor a cero.`);
        return;
      }
      out[code] = n;
    }
    onSave(out);
    onClose();
  };

  const previewMap: ExchangeRates = {
    USD: 1,
    NIO: parseFloat(inputs.NIO) || DEFAULT_EXCHANGE_RATES.NIO,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0E1525]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Coins className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Tasas de Cambio Multimoneda
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Configura cuántas unidades equivalen a 1 USD para consolidar tu patrimonio en {baseCurrency}.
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#151F34]">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Referencia base fija
            </span>
            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
              1 USD = 1.00 USD
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {EDITABLE_CODES.map((code) => (
              <div
                key={code}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-[#151F34]/70"
              >
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    1 USD en {CURRENCY_META[code].label}
                  </label>
                  <span className="font-mono text-[11px] text-slate-400">
                    {code}
                  </span>
                </div>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={inputs[code]}
                  onChange={(e) => {
                    setError('');
                    setInputs((prev) => ({ ...prev, [code]: e.target.value }));
                  }}
                  className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm font-bold tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#0E1525] dark:text-white"
                  required
                />
                {baseCurrency !== code && (
                  <div className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    100 {code} ≈{' '}
                    {formatCurrency(
                      convertCurrency(100, code, baseCurrency, previewMap),
                      baseCurrency
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restablecer sugeridas</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-11 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-11 rounded-xl bg-indigo-600 px-5 text-xs font-bold text-white hover:bg-indigo-700 dark:bg-indigo-500"
              >
                Guardar tasas
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
