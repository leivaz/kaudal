import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Mail,
  MessageCircle,
  Share2,
  Wallet,
  X,
} from 'lucide-react';
import { FinanceState } from '../types/finance';
import {
  formatDateShort,
  getAccountCurrency,
  getLoanCurrency,
  getTodayISO,
  getTransactionCurrency,
} from '../utils/financeMath';
import { usePrivacy } from '../context/PrivacyContext';
import {
  buildWeeklyReportData,
  buildWeeklyReportPDF,
  exportWeeklyReportCSV,
  exportWeeklyReportPDF,
  formatWeeklyReportText,
  WeeklyReportPeriodMode,
} from '../utils/weeklyReport';

interface WeeklyReportModalProps {
  state: FinanceState;
  recipientEmail?: string | null;
  onClose: () => void;
}

export const WeeklyReportModal: React.FC<WeeklyReportModalProps> = ({
  state,
  recipientEmail,
  onClose,
}) => {
  const todayISO = getTodayISO();
  const { maskMoney } = usePrivacy();
  const [periodMode, setPeriodMode] =
    useState<WeeklyReportPeriodMode>('closed-week');
  const [copied, setCopied] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [showEmailOptions, setShowEmailOptions] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const report = useMemo(
    () => buildWeeklyReportData(state, todayISO, periodMode),
    [state, todayISO, periodMode]
  );

  const plainText = useMemo(
    () => formatWeeklyReportText(report, state.currency),
    [report, state.currency]
  );

  const targetEmail = (
    state.weeklyReportSettings?.recipientEmail ||
    recipientEmail ||
    ''
  ).trim();

  const emailSubject = `Kaudal - Reporte Semanal (${report.periodLabel})`;
  const emailBodyText = useMemo(
    () =>
      plainText.length > 1400
        ? `${plainText.slice(0, 1400)}\n\n[Resumen recortado - adjunta o descarga el PDF completo desde Kaudal]`
        : plainText,
    [plainText]
  );

  const mailtoHref = useMemo(() => {
    return `mailto:${encodeURIComponent(targetEmail)}?subject=${encodeURIComponent(
      emailSubject
    )}&body=${encodeURIComponent(emailBodyText)}`;
  }, [emailBodyText, emailSubject, targetEmail]);

  const gmailWebHref = useMemo(() => {
    const params = new URLSearchParams({
      view: 'cm',
      fs: '1',
      to: targetEmail,
      su: emailSubject,
      body: emailBodyText,
    });
    return `https://mail.google.com/mail/?${params.toString()}`;
  }, [emailBodyText, emailSubject, targetEmail]);

  const whatsappHref = useMemo(() => {
    const text =
      plainText.length > 1800
        ? `${plainText.slice(0, 1800)}\n...`
        : plainText;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [plainText]);

  const showTempNotice = (msg: string) => {
    setActionNotice(msg);
    window.setTimeout(() => {
      setActionNotice((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleDownloadPdf = async () => {
    if (generatingPdf) return;
    setGeneratingPdf(true);
    try {
      const filename = await exportWeeklyReportPDF(
        report,
        state.currency,
        state.accounts
      );
      showTempNotice(`PDF descargado: ${filename}`);
    } catch {
      showTempNotice('No se pudo generar el PDF. Intenta de nuevo.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleSharePdfOrText = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) return;
    setGeneratingPdf(true);
    try {
      const { blob, filename } = await buildWeeklyReportPDF(
        report,
        state.currency,
        state.accounts
      );
      const pdfFile = new File([blob], filename, { type: 'application/pdf' });
      const canShareFiles =
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [pdfFile] });

      if (canShareFiles) {
        await navigator.share({
          title: emailSubject,
          text: `Reporte semanal de Kaudal (${report.periodLabel})`,
          files: [pdfFile],
        });
      } else {
        await navigator.share({
          title: emailSubject,
          text: plainText,
        });
      }
    } catch {
      // user cancelled share
    } finally {
      setGeneratingPdf(false);
    }
  };

  const canShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[3px] sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl dark:bg-[#0E1525]">
        {/* Header */}
        <div className="bg-gradient-to-br from-[#0B1021] via-[#131D3B] to-[#1E1B4B] px-6 py-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                <FileText className="h-4 w-4" />
                <span>Reporte Semanal de los Lunes</span>
              </div>
              <h2 className="mt-1 font-display text-xl font-bold tracking-tight">
                Resumen de Cuentas y Movimientos
              </h2>
              <p className="mt-0.5 text-xs text-slate-300">
                Periodo: {report.periodLabel} · {report.txCount}{' '}
                {report.txCount === 1 ? 'movimiento' : 'movimientos'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
              aria-label="Cerrar reporte semanal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPeriodMode('closed-week')}
              className={`h-9 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                periodMode === 'closed-week'
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              Semana cerrada (Lun–Dom)
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('current-week')}
              className={`h-9 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                periodMode === 'current-week'
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              Semana actual en curso
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Patrimonio y Cuentas KPI Strip */}
          <section className="space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Estado de Cuentas y Patrimonio
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Saldo en cuentas
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                  {maskMoney(report.liquidCash, state.currency)}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Patrimonio neto
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {maskMoney(report.netWorth, state.currency)}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Por cobrar
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                  +{maskMoney(report.receivableTotal, state.currency)}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Por pagar
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  -{maskMoney(report.payableTotal, state.currency)}
                </div>
              </div>
            </div>

            {report.accounts.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white px-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#151F34]/60">
                {report.accounts.map((acc) => {
                  const accCurr = getAccountCurrency(acc, state.currency);
                  return (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: acc.accentColor || '#4F46E5' }}
                        >
                          <Wallet className="h-3.5 w-3.5" />
                        </span>
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {acc.name}
                          </div>
                          {acc.institution && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {acc.institution}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {maskMoney(acc.balance, accCurr)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Movimientos de la semana */}
          <section className="space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Resumen de Movimientos ({report.periodLabel})
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/50 p-4 dark:border-emerald-900/40 dark:bg-emerald-950/20">
                <div className="flex items-center justify-between text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <span>Ingresos</span>
                  <ArrowUpRight className="h-4 w-4" />
                </div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                  +{maskMoney(report.incomeTotal, state.currency)}
                </div>
                {report.incomeDeltaPct !== null && (
                  <div className="mt-1 text-[11px] text-emerald-600/80 dark:text-emerald-400/80">
                    {report.incomeDeltaPct >= 0 ? '+' : ''}
                    {report.incomeDeltaPct.toFixed(0)}% vs. semana previa
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-rose-200/70 bg-rose-50/50 p-4 dark:border-rose-900/40 dark:bg-rose-950/20">
                <div className="flex items-center justify-between text-xs font-medium text-rose-700 dark:text-rose-300">
                  <span>Gastos</span>
                  <ArrowDownRight className="h-4 w-4" />
                </div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-700 dark:text-rose-300">
                  -{maskMoney(report.expenseTotal, state.currency)}
                </div>
                {report.expenseDeltaPct !== null && (
                  <div className="mt-1 text-[11px] text-rose-600/80 dark:text-rose-400/80">
                    {report.expenseDeltaPct >= 0 ? '+' : ''}
                    {report.expenseDeltaPct.toFixed(0)}% vs. semana previa
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Flujo neto semanal
                </div>
                <div
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    report.netFlow >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {report.netFlow >= 0 ? '+' : ''}
                  {maskMoney(report.netFlow, state.currency)}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {report.txCount} registros en el periodo
                </div>
              </div>
            </div>

            {report.topExpenseCategories.length > 0 && (
              <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#151F34]/60">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Principales gastos por categoría
                </div>
                {report.topExpenseCategories.map((cat) => (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {cat.category}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {maskMoney(cat.amount, state.currency)} · {cat.pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400"
                        style={{ width: `${Math.min(100, Math.max(4, cat.pct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {report.transactions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                No se registraron movimientos en {report.periodLabel}.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white px-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#151F34]/60">
                {report.transactions.slice(0, 20).map((tx) => {
                  const txCurr = getTransactionCurrency(
                    tx,
                    state.accounts,
                    state.currency
                  );
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900 dark:text-white">
                          {tx.description}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateShort(tx.date)} · {tx.category}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono font-bold tabular-nums ${
                          tx.type === 'income'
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
                {report.transactions.length > 20 && (
                  <div className="py-2.5 text-center text-[11px] text-slate-500 dark:text-slate-400">
                    Mostrando 20 de {report.transactions.length} movimientos. Exporta CSV para ver el listado completo.
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Próximos 7 días */}
          {(report.upcomingLoans.length > 0 ||
            report.upcomingSubscriptions.length > 0) && (
            <section className="space-y-2.5">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Compromisos próximos 7 días
                </h3>
              </div>
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white px-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#151F34]/60">
                {report.upcomingLoans.map((item) => {
                  const loanCurr = getLoanCurrency(item.loan, state.currency);
                  return (
                    <div
                      key={item.installment.id}
                      className="flex items-center justify-between py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {item.loan.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateShort(item.installment.dueDate)} ·{' '}
                          {item.loan.direction === 'granted'
                            ? 'Cobro esperado'
                            : 'Pago por hacer'}
                        </div>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          item.loan.direction === 'granted'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {item.loan.direction === 'granted' ? '+' : '-'}
                        {maskMoney(item.amountLeft, loanCurr)}
                      </span>
                    </div>
                  );
                })}
                {report.upcomingSubscriptions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Suscripción · {sub.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDateShort(sub.nextBillingDate)} · {sub.provider}
                      </div>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      -{maskMoney(sub.amount, state.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Footer Actions: Enviar / Compartir / Exportar */}
        <div className="no-print border-t border-slate-200/80 bg-slate-50/90 px-6 py-4 dark:border-slate-800 dark:bg-[#0B1120]">
          {actionNotice && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{actionNotice}</span>
            </div>
          )}

          {showEmailOptions && (
            <div className="mb-3 rounded-2xl border border-indigo-200/80 bg-white p-3.5 shadow-sm dark:border-indigo-900/50 dark:bg-[#151F34]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Enviar reporte{targetEmail ? ` a ${targetEmail}` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => setShowEmailOptions(false)}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  Cerrar
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {canShare && (
                  <button
                    type="button"
                    disabled={generatingPdf}
                    onClick={handleSharePdfOrText}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Enviar PDF por app</span>
                  </button>
                )}
                <a
                  href={gmailWebHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    void handleDownloadPdf();
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/60 dark:bg-indigo-950/50 dark:text-indigo-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Descargar PDF y abrir Gmail</span>
                </a>
                <a
                  href={mailtoHref}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-200"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>App de correo</span>
                </a>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                Si usas Gmail web en PC, el PDF se descargará automático para que solo lo arrastres al correo.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEmailOptions((prev) => !prev)}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 whitespace-nowrap dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Mail className="h-4 w-4" />
              <span>Enviar por correo</span>
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 whitespace-nowrap dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <MessageCircle className="h-4 w-4" />
              <span>WhatsApp</span>
            </a>

            {canShare && (
              <button
                type="button"
                disabled={generatingPdf}
                onClick={handleSharePdfOrText}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-400 disabled:opacity-60 whitespace-nowrap dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
              >
                <Share2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>Compartir PDF</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-400 whitespace-nowrap dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <span>Copiar</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => exportWeeklyReportCSV(report, state.currency)}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-400 whitespace-nowrap dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
            >
              <Download className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              disabled={generatingPdf}
              onClick={handleDownloadPdf}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-400 disabled:opacity-60 whitespace-nowrap dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
            >
              <Download className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span>{generatingPdf ? 'Generando...' : 'PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
