import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellOff,
  BellRing,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Send,
  Smartphone,
} from 'lucide-react';
import {
  AlertSettings,
  FinancialAlert,
  FinanceState,
  Loan,
  LoanInstallment,
} from '../types/finance';
import {
  convertCurrency,
  diffDays,
  formatDateShort,
  getLoanCurrency,
  getTodayISO,
} from '../utils/financeMath';
import { usePrivacy } from '../context/PrivacyContext';
import {
  collectDueLoanReminders,
  getLoanPushPermissionState,
  LoanPushDeliveryResult,
  PushPermissionState,
  requestLoanPushPermission,
} from '../utils/loanNotifications';

interface AlertsCalendarViewProps {
  state: FinanceState;
  alerts: FinancialAlert[];
  onUpdateAlertSettings: (next: AlertSettings) => void;
  onDismissAlert: (id: string) => void;
  onRestoreDismissedAlerts: () => void;
  onOpenPaymentModal: (loan: Loan, installment: LoanInstallment) => void;
  onOpenSubscriptions?: () => void;
  onTestLoanPush: () => Promise<{
    ok: boolean;
    permission: PushPermissionState;
    usedRealLoan: boolean;
  }>;
  onSendDueLoanPushNow: () => Promise<LoanPushDeliveryResult>;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export const AlertsCalendarView: React.FC<AlertsCalendarViewProps> = ({
  state,
  alerts,
  onUpdateAlertSettings,
  onDismissAlert,
  onRestoreDismissedAlerts,
  onOpenPaymentModal,
  onOpenSubscriptions,
  onTestLoanPush,
  onSendDueLoanPushNow,
}) => {
  const todayISO = getTodayISO();
  const { maskMoney } = usePrivacy();
  const [todayY, todayM] = todayISO.split('-').map(Number);

  const [viewYear, setViewYear] = useState(todayY);
  const [viewMonth, setViewMonth] = useState(todayM); // 1-12
  const [selectedDayISO, setSelectedDayISO] = useState<string>(todayISO);
  const [severityFilter, setSeverityFilter] = useState<
    'all' | 'critical' | 'warning'
  >('all');
  const [pushPermission, setPushPermission] = useState<PushPermissionState>(() =>
    getLoanPushPermissionState()
  );
  const [pushFeedback, setPushFeedback] = useState<{
    tone: 'success' | 'warning' | 'info';
    text: string;
  } | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  const duePushItems = useMemo(
    () => collectDueLoanReminders(state.loans, state.alertSettings, todayISO),
    [state.loans, state.alertSettings, todayISO]
  );

  const loanPushEnabled =
    state.alertSettings.enableLoanPushNotifications !== false;
  const overduePushEnabled =
    state.alertSettings.notifyOverdueLoansPush !== false;

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const nextPerm = await requestLoanPushPermission();
      setPushPermission(nextPerm);
      if (nextPerm === 'granted') {
        onUpdateAlertSettings({
          ...state.alertSettings,
          enableLoanPushNotifications: true,
        });
        const delivery = await onSendDueLoanPushNow();
        if (delivery.sentCount > 0) {
          setPushFeedback({
            tone: 'success',
            text: `Notificaciones push activadas. Se enviaron ${delivery.sentCount} recordatorio(s) de vencimiento.`,
          });
        } else {
          setPushFeedback({
            tone: 'success',
            text: 'Notificaciones push PWA activadas en este dispositivo.',
          });
        }
      } else if (nextPerm === 'denied') {
        setPushFeedback({
          tone: 'warning',
          text: 'El navegador bloqueó el permiso. Habilítalo en los ajustes del sitio para recibir recordatorios.',
        });
      } else {
        setPushFeedback({
          tone: 'info',
          text: 'No se concedió el permiso todavía. Puedes volver a intentarlo cuando quieras.',
        });
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPushClick = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const res = await onTestLoanPush();
      setPushPermission(res.permission);
      if (res.ok) {
        setPushFeedback({
          tone: 'success',
          text: res.usedRealLoan
            ? 'Notificación push de prueba enviada con tus datos de préstamo reales.'
            : 'Notificación push de prueba enviada mediante el Service Worker PWA.',
        });
      } else if (res.permission === 'denied') {
        setPushFeedback({
          tone: 'warning',
          text: 'Las notificaciones están bloqueadas en el navegador. Actívalas en la configuración del sitio.',
        });
      } else if (res.permission === 'unsupported') {
        setPushFeedback({
          tone: 'warning',
          text: 'Este navegador no soporta notificaciones push locales. En iOS, instala Kaudal en tu pantalla de inicio.',
        });
      } else {
        setPushFeedback({
          tone: 'info',
          text: 'Concede permiso de notificaciones para enviar la prueba.',
        });
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendPendingNow = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const res = await onSendDueLoanPushNow();
      setPushPermission(res.permission);
      if (res.sentCount > 0) {
        setPushFeedback({
          tone: 'success',
          text: `Se enviaron ${res.sentCount} recordatorio(s) push para ${res.totalDueCount} préstamo(s) próximo(s) o vencido(s).`,
        });
      } else if (res.reason === 'no_due_loans') {
        setPushFeedback({
          tone: 'info',
          text: `No tienes cuotas vencidas ni por vencer dentro de los próximos ${state.alertSettings.daysBeforeDue} días.`,
        });
      } else if (res.permission !== 'granted') {
        setPushFeedback({
          tone: 'warning',
          text: 'Activa primero el permiso de notificaciones en este dispositivo.',
        });
      }
    } finally {
      setPushBusy(false);
    }
  };

  const monthKey = `${viewYear}-${String(viewMonth).padStart(2, '0')}`;
  const monthTitle = new Date(viewYear, viewMonth - 1, 1).toLocaleDateString(
    'es-ES',
    { month: 'long', year: 'numeric' }
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<
      string,
      { loan: Loan; installment: LoanInstallment; amountLeft: number }[]
    >();
    for (const loan of state.loans) {
      for (const inst of loan.installments) {
        const list = map.get(inst.dueDate) ?? [];
        list.push({
          loan,
          installment: inst,
          amountLeft: Math.max(0, inst.totalAmount - inst.paidAmount),
        });
        map.set(inst.dueDate, list);
      }
    }
    return map;
  }, [state.loans]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth - 1, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const cells: (string | null)[] = [];

    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(`${monthKey}-${String(d).padStart(2, '0')}`);
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth, monthKey]);

  const selectedEvents = eventsByDate.get(selectedDayISO) ?? [];

  const filteredAlerts = alerts.filter((a) => {
    if (severityFilter === 'critical') return a.severity === 'critical';
    if (severityFilter === 'warning')
      return a.severity === 'warning' || a.severity === 'critical';
    return true;
  });

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth - 1 + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth() + 1);
  };

  return (
    <div className="space-y-6">
      {/* Alert Settings Bar */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <BellRing className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Reglas de Notificación y Alertas Preventivas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Personaliza con cuántos días de anticipación se activan los avisos de vencimiento.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <span className="font-medium">Anticipación:</span>
              <select
                value={state.alertSettings.daysBeforeDue}
                onChange={(e) =>
                  onUpdateAlertSettings({
                    ...state.alertSettings,
                    daysBeforeDue: Number(e.target.value),
                  })
                }
                className="h-11 rounded-xl border border-slate-200 bg-slate-50/80 px-3 font-mono text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
              >
                <option value={3}>3 días antes</option>
                <option value={7}>7 días antes</option>
                <option value={15}>15 días antes</option>
                <option value={30}>30 días antes</option>
              </select>
            </label>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2 text-slate-700 dark:border-slate-800 dark:bg-[#151F34] dark:text-slate-200">
              <input
                type="checkbox"
                checked={state.alertSettings.enableLiquidityRiskAlert}
                onChange={(e) =>
                  onUpdateAlertSettings({
                    ...state.alertSettings,
                    enableLiquidityRiskAlert: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 accent-indigo-600"
              />
              <span className="font-medium">Alerta riesgo de liquidez (14d)</span>
            </label>
          </div>
        </div>
      </section>

      {/* PWA Push Notifications for Loan Due Dates */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 dark:bg-indigo-500">
              <Smartphone className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Notificaciones Push de Vencimientos (PWA)
                </h2>
                <span
                  className={`inline-flex items-center rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${
                    pushPermission === 'granted'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : pushPermission === 'denied'
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                >
                  {pushPermission === 'granted'
                    ? 'Permiso activo'
                    : pushPermission === 'denied'
                    ? 'Bloqueadas en navegador'
                    : pushPermission === 'unsupported'
                    ? 'No compatible'
                    : 'Pendiente de activar'}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Recibe recordatorios push directos en tu dispositivo para cobros y pagos de préstamos próximos (hasta{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {state.alertSettings.daysBeforeDue} días antes
                </span>
                ) o vencidos. Hoy tienes{' '}
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {duePushItems.length}
                </span>{' '}
                {duePushItems.length === 1
                  ? 'vencimiento en ventana.'
                  : 'vencimientos en ventana.'}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            {pushPermission === 'default' && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={handleEnablePush}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-600"
              >
                <BellRing className="h-4 w-4" />
                <span>Activar notificaciones push</span>
              </button>
            )}

            <button
              type="button"
              disabled={pushBusy || pushPermission === 'unsupported'}
              onClick={handleTestPushClick}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-indigo-500 hover:text-indigo-600 disabled:opacity-50 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-100 dark:hover:border-indigo-400"
            >
              <Send className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span>Probar notificación push</span>
            </button>

            {pushPermission === 'granted' && duePushItems.length > 0 && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={handleSendPendingNow}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:hover:bg-emerald-600"
              >
                <BellRing className="h-4 w-4" />
                <span>Enviar avisos pendientes ({duePushItems.length})</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-[#151F34]">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Recordatorios push de vencimientos próximos
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Avisa automáticamente 1 vez al día cuando una cuota esté por vencer o venza hoy
              </div>
            </div>
            <input
              type="checkbox"
              checked={loanPushEnabled}
              onChange={(e) =>
                onUpdateAlertSettings({
                  ...state.alertSettings,
                  enableLoanPushNotifications: e.target.checked,
                })
              }
              className="h-5 w-5 shrink-0 rounded border-slate-300 accent-indigo-600"
            />
          </label>

          <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-[#151F34]">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Incluir cobros y pagos vencidos
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Envía aviso prioritario si una cuota superó la fecha límite y días de gracia
              </div>
            </div>
            <input
              type="checkbox"
              checked={overduePushEnabled}
              disabled={!loanPushEnabled}
              onChange={(e) =>
                onUpdateAlertSettings({
                  ...state.alertSettings,
                  notifyOverdueLoansPush: e.target.checked,
                })
              }
              className="h-5 w-5 shrink-0 rounded border-slate-300 accent-indigo-600 disabled:opacity-50"
            />
          </label>
        </div>

        {pushPermission === 'denied' && (
          <div className="mt-3 rounded-xl border border-rose-200/80 bg-rose-50/80 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/35 dark:text-rose-200">
            El permiso de notificaciones está bloqueado para este sitio. Abre el ícono de candado / configuración del navegador junto a la URL, cambia <strong>Notificaciones</strong> a <strong>Permitir</strong> y recarga la PWA.
          </div>
        )}

        {pushFeedback && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
              pushFeedback.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-200'
                : pushFeedback.tone === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-200'
                : 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900/50 dark:bg-indigo-950/35 dark:text-indigo-200'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{pushFeedback.text}</span>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Monthly Calendar */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-7 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                <CalendarIcon className="h-4 w-4" />
              </span>
              <h2 className="font-display text-base font-bold capitalize text-slate-900 dark:text-white">
                {monthTitle}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-300"
                aria-label="Mes anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewYear(todayY);
                  setViewMonth(todayM);
                  setSelectedDayISO(todayISO);
                }}
                className="h-10 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-300"
                aria-label="Mes siguiente"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1.5">
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((dateISO, idx) => {
              if (!dateISO) {
                return <div key={`empty-${idx}`} className="h-16 rounded-xl" />;
              }
              const dayNum = Number(dateISO.slice(-2));
              const evs = eventsByDate.get(dateISO) ?? [];
              const unpaid = evs.filter((e) => e.installment.status !== 'paid');
              const hasOverdue = unpaid.some(
                (e) => diffDays(todayISO, dateISO) < -e.loan.graceDays
              );
              const isSelected = selectedDayISO === dateISO;
              const isToday = dateISO === todayISO;

              return (
                <button
                  key={dateISO}
                  type="button"
                  onClick={() => setSelectedDayISO(dateISO)}
                  className={`flex h-16 flex-col justify-between rounded-xl border p-2 text-left transition-colors ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-50/60 dark:border-indigo-500 dark:bg-indigo-950/35'
                      : 'border-slate-100 hover:border-indigo-300 dark:border-slate-800 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isToday
                          ? 'font-bold text-indigo-600 dark:text-indigo-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {dayNum}
                    </span>
                    {evs.length > 0 && (
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          hasOverdue
                            ? 'text-rose-600 dark:text-rose-400'
                            : unpaid.length > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {evs.length}
                      </span>
                    )}
                  </div>

                  {evs.length > 0 && (
                    <div className="truncate font-mono text-[10px] tabular-nums text-slate-600 dark:text-slate-300">
                      {maskMoney(
                        evs.reduce(
                          (s, e) =>
                            s +
                            convertCurrency(
                              e.installment.totalAmount,
                              getLoanCurrency(e.loan, state.currency),
                              state.currency,
                              state.exchangeRates
                            ),
                          0
                        ),
                        state.currency
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Day Detail Inspector */}
          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="mb-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              Vencimientos del {formatDateShort(selectedDayISO)}
            </div>
            {selectedEvents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No hay pagos programados para esta fecha.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {selectedEvents.map(({ loan, installment, amountLeft }) => (
                  <div
                    key={installment.id}
                    className="flex items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {loan.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {loan.counterparty} ·{' '}
                        {loan.direction === 'granted'
                          ? 'Cobro esperado'
                          : 'Pago programado'}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {maskMoney(
                          installment.status === 'paid'
                            ? installment.totalAmount
                            : amountLeft,
                          getLoanCurrency(loan, state.currency)
                        )}
                      </span>
                      {installment.status === 'paid' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Pagada</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenPaymentModal(loan, installment)}
                          className="h-9 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500"
                        >
                          {loan.direction === 'granted' ? 'Cobrar' : 'Pagar'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Alert Center Inbox */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 xl:col-span-5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Bandeja de Alertas ({filteredAlerts.length})
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#151F34]">
                {(
                  [
                    ['all', 'Todas'],
                    ['critical', 'Críticas'],
                    ['warning', 'Urgentes'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSeverityFilter(k)}
                    className={`h-8 rounded-lg px-3 text-[11px] font-semibold transition-colors ${
                      severityFilter === k
                        ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {state.dismissedAlertIds.length > 0 && (
                <button
                  type="button"
                  onClick={onRestoreDismissedAlerts}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-400"
                  title="Restaurar alertas ocultas"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 px-4 text-center dark:border-slate-800">
              <span className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Sin alertas pendientes en esta categoría
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Tus compromisos financieros se encuentran al día.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAlerts.map((alert) => {
                const loan = alert.loanId
                  ? state.loans.find((l) => l.id === alert.loanId)
                  : undefined;
                const inst =
                  loan && alert.installmentId
                    ? loan.installments.find(
                        (i) => i.id === alert.installmentId
                      )
                    : undefined;

                return (
                  <div key={alert.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold">
                        <AlertTriangle
                          className={`h-4 w-4 shrink-0 ${
                            alert.severity === 'critical'
                              ? 'text-rose-600 dark:text-rose-400'
                              : alert.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-indigo-600 dark:text-indigo-400'
                          }`}
                        />
                        <span className="text-slate-900 dark:text-white">
                          {alert.title}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDismissAlert(alert.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                        title="Ocultar alerta"
                      >
                        <BellOff className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {alert.description}
                    </p>

                    <div className="mt-2.5 flex items-center justify-between text-xs">
                      {alert.amount !== undefined ? (
                        <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {maskMoney(alert.amount, alert.currency ?? state.currency)}
                        </span>
                      ) : (
                        <span />
                      )}

                      {loan && inst && (
                        <button
                          type="button"
                          onClick={() => onOpenPaymentModal(loan, inst)}
                          className="h-9 rounded-xl bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                        >
                          {alert.actionLabel ?? 'Gestionar'}
                        </button>
                      )}

                      {alert.subscriptionId && onOpenSubscriptions && (
                        <button
                          type="button"
                          onClick={onOpenSubscriptions}
                          className="h-9 rounded-xl bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                        >
                          {alert.actionLabel ?? 'Gestionar suscripción'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

