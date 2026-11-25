import {
  AlertSettings,
  CurrencyCode,
  Loan,
  LoanInstallment,
} from '../types/finance';
import {
  diffDays,
  formatCurrency,
  formatDateShort,
  roundMoney,
} from './financeMath';

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface DueLoanReminderItem {
  loan: Loan;
  installment: LoanInstallment;
  amountLeft: number;
  daysUntil: number;
  isOverdue: boolean;
  urgencyRank: number;
}

export interface LoanPushDeliveryResult {
  sentCount: number;
  totalDueCount: number;
  skippedAlreadySentCount: number;
  permission: PushPermissionState;
  reason?: 'unsupported' | 'permission_required' | 'disabled' | 'no_due_loans' | 'already_sent_today';
}

const PUSH_SENT_STORAGE_PREFIX = 'kaudal-loan-push-sent-v1-';

export function isPushNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getLoanPushPermissionState(): PushPermissionState {
  if (!isPushNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestLoanPushPermission(): Promise<PushPermissionState> {
  if (!isPushNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export function collectDueLoanReminders(
  loans: Loan[],
  alertSettings: AlertSettings,
  todayISO: string
): DueLoanReminderItem[] {
  const daysWindow = Math.max(1, Number(alertSettings.daysBeforeDue || 7));
  const includeOverdue = alertSettings.notifyOverdueLoansPush !== false;
  const items: DueLoanReminderItem[] = [];

  for (const loan of loans) {
    const unpaid = loan.installments.filter((i) => i.status !== 'paid');
    if (unpaid.length === 0) continue;

    // Pick the earliest unpaid installment for each loan so notifications stay clear and concise
    const nextInst = unpaid[0];
    const daysUntil = diffDays(todayISO, nextInst.dueDate);
    const isOverdue = daysUntil < -loan.graceDays;

    if (isOverdue) {
      if (!includeOverdue) continue;
    } else if (daysUntil > daysWindow) {
      continue;
    }

    const amountLeft = roundMoney(
      Math.max(0, nextInst.totalAmount - nextInst.paidAmount)
    );
    if (amountLeft <= 0) continue;

    const urgencyRank = isOverdue
      ? 0
      : daysUntil <= 0
      ? 1
      : 2 + daysUntil;

    items.push({
      loan,
      installment: nextInst,
      amountLeft,
      daysUntil,
      isOverdue,
      urgencyRank,
    });
  }

  return items.sort(
    (a, b) =>
      a.urgencyRank - b.urgencyRank || a.daysUntil - b.daysUntil
  );
}

function buildReminderCopy(
  item: DueLoanReminderItem,
  currency: CurrencyCode
): { title: string; body: string; requireInteraction: boolean } {
  const { loan, installment, amountLeft, daysUntil, isOverdue } = item;
  const isReceivable = loan.direction === 'granted';
  const amountFormatted = formatCurrency(amountLeft, currency);
  const dueFormatted = formatDateShort(installment.dueDate);

  if (isOverdue) {
    const daysLate = Math.abs(daysUntil);
    return {
      title: isReceivable
        ? `Cobro vencido: ${loan.title}`
        : `Préstamo vencido: ${loan.title}`,
      body: `${loan.counterparty} · ${amountFormatted} · Venció hace ${daysLate} día${
        daysLate === 1 ? '' : 's'
      } (${dueFormatted}).`,
      requireInteraction: true,
    };
  }

  if (daysUntil === 0) {
    return {
      title: isReceivable
        ? `Cobro vence hoy: ${loan.title}`
        : `Pago vence hoy: ${loan.title}`,
      body: `${loan.counterparty} · ${amountFormatted} · Cuota #${installment.installmentNumber} vence hoy.`,
      requireInteraction: true,
    };
  }

  if (daysUntil < 0) {
    const daysPast = Math.abs(daysUntil);
    return {
      title: isReceivable
        ? `Cobro en gracia: ${loan.title}`
        : `Pago en gracia: ${loan.title}`,
      body: `${loan.counterparty} · ${amountFormatted} · ${daysPast} día${
        daysPast === 1 ? '' : 's'
      } desde vencimiento.`,
      requireInteraction: true,
    };
  }

  return {
    title: isReceivable
      ? `Cobro próximo: ${loan.title}`
      : `Vencimiento próximo: ${loan.title}`,
    body: `${loan.counterparty} · ${amountFormatted} · Vence en ${daysUntil} día${
      daysUntil === 1 ? '' : 's'
    } (${dueFormatted}).`,
    requireInteraction: daysUntil <= 1,
  };
}

async function getReadyServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
    ]);
    return reg;
  } catch {
    return null;
  }
}

interface PWANotificationOptions extends NotificationOptions {
  renotify?: boolean;
  actions?: { action: string; title: string }[];
}

async function showPWANotification(
  title: string,
  options: PWANotificationOptions
): Promise<boolean> {
  if (getLoanPushPermissionState() !== 'granted') return false;

  const reg = await getReadyServiceWorker();
  if (reg && 'showNotification' in reg) {
    try {
      await reg.showNotification(title, options);
      return true;
    } catch {
      // Retry without actions if a browser rejects NotificationAction options
      try {
        const { actions: _ignored, ...fallbackOpts } = options;
        await reg.showNotification(title, fallbackOpts);
        return true;
      } catch {
        // Fallback to window Notification below
      }
    }
  }

  try {
    const { actions: _ignoredActions, renotify: _ignoredRenotify, ...basicOpts } =
      options;
    new Notification(title, basicOpts);
    return true;
  } catch {
    return false;
  }
}

function readSentKeysForToday(uid: string, todayISO: string): Set<string> {
  try {
    const raw = localStorage.getItem(`${PUSH_SENT_STORAGE_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { dateISO?: string; keys?: string[] };
    if (parsed.dateISO !== todayISO || !Array.isArray(parsed.keys)) {
      return new Set();
    }
    return new Set(parsed.keys.map(String));
  } catch {
    return new Set();
  }
}

function writeSentKeysForToday(
  uid: string,
  todayISO: string,
  keys: Set<string>
): void {
  try {
    localStorage.setItem(
      `${PUSH_SENT_STORAGE_PREFIX}${uid}`,
      JSON.stringify({
        dateISO: todayISO,
        keys: Array.from(keys).slice(0, 200),
      })
    );
  } catch {
    // ignore quota errors
  }
}

function makeItemDedupKey(item: DueLoanReminderItem): string {
  const bucket = item.isOverdue
    ? 'overdue'
    : item.daysUntil === 0
    ? 'today'
    : 'upcoming';
  return `${item.loan.id}:${item.installment.id}:${bucket}`;
}

export async function deliverLoanDuePushNotifications(params: {
  uid: string;
  loans: Loan[];
  currency: CurrencyCode;
  alertSettings: AlertSettings;
  todayISO: string;
  force?: boolean;
}): Promise<LoanPushDeliveryResult> {
  const { uid, loans, currency, alertSettings, todayISO, force = false } = params;
  const permission = getLoanPushPermissionState();

  if (permission === 'unsupported') {
    return {
      sentCount: 0,
      totalDueCount: 0,
      skippedAlreadySentCount: 0,
      permission,
      reason: 'unsupported',
    };
  }

  if (permission !== 'granted') {
    return {
      sentCount: 0,
      totalDueCount: 0,
      skippedAlreadySentCount: 0,
      permission,
      reason: 'permission_required',
    };
  }

  if (!force && alertSettings.enableLoanPushNotifications === false) {
    return {
      sentCount: 0,
      totalDueCount: 0,
      skippedAlreadySentCount: 0,
      permission,
      reason: 'disabled',
    };
  }

  const allDue = collectDueLoanReminders(loans, alertSettings, todayISO);
  if (allDue.length === 0) {
    return {
      sentCount: 0,
      totalDueCount: 0,
      skippedAlreadySentCount: 0,
      permission,
      reason: 'no_due_loans',
    };
  }

  const alreadySent = force
    ? new Set<string>()
    : readSentKeysForToday(uid, todayISO);
  const pendingToSend = allDue.filter(
    (item) => !alreadySent.has(makeItemDedupKey(item))
  );

  if (pendingToSend.length === 0) {
    return {
      sentCount: 0,
      totalDueCount: allDue.length,
      skippedAlreadySentCount: allDue.length,
      permission,
      reason: 'already_sent_today',
    };
  }

  // Send up to 2 individual urgent notifications + 1 grouped summary if more than 3
  const individualItems =
    pendingToSend.length <= 3 ? pendingToSend : pendingToSend.slice(0, 2);
  const groupedRemainder =
    pendingToSend.length <= 3 ? [] : pendingToSend.slice(2);

  let sentCount = 0;
  const nextSentKeys = readSentKeysForToday(uid, todayISO);

  for (const item of individualItems) {
    const copy = buildReminderCopy(item, currency);
    const ok = await showPWANotification(copy.title, {
      body: copy.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: `kaudal-loan-${item.loan.id}-${item.installment.id}`,
      renotify: force,
      requireInteraction: copy.requireInteraction,
      data: {
        view: 'alerts',
        loanId: item.loan.id,
        installmentId: item.installment.id,
        direction: item.loan.direction,
      },
      actions: [
        {
          action: 'open_alerts',
          title: item.loan.direction === 'granted' ? 'Ver cobro' : 'Ver pago',
        },
        { action: 'open_loans', title: 'Ir a préstamos' },
      ],
    });

    if (ok) {
      sentCount++;
      nextSentKeys.add(makeItemDedupKey(item));
    }
  }

  if (groupedRemainder.length > 0) {
    const remainderSum = roundMoney(
      groupedRemainder.reduce((s, i) => s + i.amountLeft, 0)
    );
    const summaryTitle = `Kaudal · +${groupedRemainder.length} vencimientos de préstamos`;
    const summaryBody = `Incluye ${groupedRemainder
      .slice(0, 2)
      .map((i) => i.loan.title)
      .join(', ')}${
      groupedRemainder.length > 2 ? ' y más' : ''
    } · Total ${formatCurrency(remainderSum, currency)}.`;

    const ok = await showPWANotification(summaryTitle, {
      body: summaryBody,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: `kaudal-loan-summary-${todayISO}`,
      renotify: force,
      data: { view: 'alerts' },
      actions: [{ action: 'open_alerts', title: 'Revisar calendario' }],
    });

    if (ok) {
      sentCount++;
      for (const item of groupedRemainder) {
        nextSentKeys.add(makeItemDedupKey(item));
      }
    }
  }

  if (sentCount > 0) {
    writeSentKeysForToday(uid, todayISO, nextSentKeys);
  }

  return {
    sentCount,
    totalDueCount: allDue.length,
    skippedAlreadySentCount: allDue.length - pendingToSend.length,
    permission,
  };
}

export async function sendTestLoanPushNotification(params: {
  loans: Loan[];
  currency: CurrencyCode;
  alertSettings: AlertSettings;
  todayISO: string;
}): Promise<{ ok: boolean; permission: PushPermissionState; usedRealLoan: boolean }> {
  const { loans, currency, alertSettings, todayISO } = params;
  let permission = getLoanPushPermissionState();

  if (permission === 'unsupported') {
    return { ok: false, permission, usedRealLoan: false };
  }

  if (permission === 'default') {
    permission = await requestLoanPushPermission();
  }

  if (permission !== 'granted') {
    return { ok: false, permission, usedRealLoan: false };
  }

  const dueItems = collectDueLoanReminders(loans, alertSettings, todayISO);
  if (dueItems.length > 0) {
    const top = dueItems[0];
    const copy = buildReminderCopy(top, currency);
    const ok = await showPWANotification(`${copy.title} (Prueba)`, {
      body: copy.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: `kaudal-loan-test-${Date.now()}`,
      renotify: true,
      data: {
        view: 'alerts',
        loanId: top.loan.id,
        installmentId: top.installment.id,
        direction: top.loan.direction,
      },
      actions: [{ action: 'open_alerts', title: 'Abrir alertas' }],
    });
    return { ok, permission, usedRealLoan: true };
  }

  // Fallback to an active unpaid loan preview if none are inside the due window yet
  const anyUnpaidLoan = loans.find((l) =>
    l.installments.some((i) => i.status !== 'paid')
  );
  if (anyUnpaidLoan) {
    const nextInst = anyUnpaidLoan.installments.find((i) => i.status !== 'paid')!;
    const amountLeft = roundMoney(
      Math.max(0, nextInst.totalAmount - nextInst.paidAmount)
    );
    const isReceivable = anyUnpaidLoan.direction === 'granted';
    const ok = await showPWANotification(
      `${isReceivable ? 'Cobro programado' : 'Pago programado'}: ${anyUnpaidLoan.title} (Prueba)`,
      {
        body: `${anyUnpaidLoan.counterparty} · ${formatCurrency(
          amountLeft,
          currency
        )} · Próximo vencimiento: ${formatDateShort(nextInst.dueDate)}.`,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: `kaudal-loan-test-${Date.now()}`,
        renotify: true,
        data: {
          view: 'alerts',
          loanId: anyUnpaidLoan.id,
          installmentId: nextInst.id,
          direction: anyUnpaidLoan.direction,
        },
        actions: [{ action: 'open_alerts', title: 'Ver en Kaudal' }],
      }
    );
    return { ok, permission, usedRealLoan: true };
  }

  const ok = await showPWANotification(
    'Kaudal · Recordatorios de préstamos activos',
    {
      body: `Recibirás avisos push hasta ${alertSettings.daysBeforeDue} días antes de cada cuota y cuando haya cobros o pagos vencidos.`,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: `kaudal-loan-test-${Date.now()}`,
      renotify: true,
      data: { view: 'alerts' },
      actions: [{ action: 'open_alerts', title: 'Abrir alertas' }],
    }
  );
  return { ok, permission, usedRealLoan: false };
}
