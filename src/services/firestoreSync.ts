import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { sanitizeSafeImageDataUrl } from '../utils/imageCompress';
import {
  AlertSettings,
  CategorizationRule,
  CategoryBudget,
  CurrencyCode,
  CustomCategory,
  ExchangeRates,
  FinancialAccount,
  FinanceState,
  Loan,
  QuickTemplate,
  RecurringCycle,
  RecurringRule,
  SavingsGoal,
  SecuritySettings,
  Subscription,
  SubscriptionStatus,
  Transaction,
  TransactionCategory,
  WeeklyReportSettings,
} from '../types/finance';

const VALID_CURRENCIES: CurrencyCode[] = ['USD', 'NIO'];

function isValidCurr(val: unknown): val is CurrencyCode {
  return typeof val === 'string' && VALID_CURRENCIES.includes(val as CurrencyCode);
}

function sanitizeExchangeRates(raw: unknown): ExchangeRates | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: ExchangeRates = {};
  let hasAny = false;
  for (const code of VALID_CURRENCIES) {
    const num = Number(r[code]);
    if (Number.isFinite(num) && num > 0) {
      out[code] = code === 'USD' ? 1 : num;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function sanitizeCustomCategories(raw: unknown): CustomCategory[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .slice(0, 40)
    .map((c, idx) => ({
      id: String(c.id ?? `cat-${Date.now()}-${idx}`).slice(0, 80),
      name: String(c.name ?? 'Categoría').trim().slice(0, 60) || 'Categoría',
      type: c.type === 'income' ? ('income' as const) : ('expense' as const),
      color: String(c.color ?? '#4F46E5').slice(0, 24),
      ...(typeof c.iconKey === 'string' && c.iconKey
        ? { iconKey: c.iconKey.slice(0, 32) }
        : {}),
      ...(c.rule503020Bucket === 'needs' || c.rule503020Bucket === 'wants'
        ? { rule503020Bucket: c.rule503020Bucket }
        : {}),
    }));
}

function sanitizeCategorizationRules(raw: unknown): CategorizationRule[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .slice(0, 50)
    .map((r, idx) => ({
      id: String(r.id ?? `catrule-${Date.now()}-${idx}`).slice(0, 80),
      keyword: String(r.keyword ?? '').trim().slice(0, 60),
      matchType: r.matchType === 'startsWith' ? ('startsWith' as const) : ('contains' as const),
      type: r.type === 'income' ? ('income' as const) : ('expense' as const),
      category: String(r.category ?? 'Otros Gastos').trim().slice(0, 60) || 'Otros Gastos',
      ...(typeof r.accountId === 'string' && r.accountId.trim()
        ? { accountId: r.accountId.trim().slice(0, 128) }
        : {}),
      enabled: r.enabled !== false,
    }))
    .filter((r) => r.keyword.length > 0);
}

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  pinEnabled: false,
  inactivityMinutes: 15,
};

export const DEFAULT_WEEKLY_REPORT_SETTINGS: WeeklyReportSettings = {
  enabled: true,
  browserNotifications: true,
  autoOpenOnMonday: true,
};

export function subscribeUserFinance(
  userId: string,
  callbacks: {
    onWorkspace: (
      data: {
        currency: CurrencyCode;
        exchangeRates?: ExchangeRates;
        alertSettings: AlertSettings;
        dismissedAlertIds: string[];
        goals: SavingsGoal[];
        quickTemplates: QuickTemplate[];
        recurringRules: RecurringRule[];
        customCategories: CustomCategory[];
        categorizationRules: CategorizationRule[];
        securitySettings: SecuritySettings;
        weeklyReportSettings: WeeklyReportSettings;
      },
      exists: boolean
    ) => void;
    onAccounts: (accounts: FinancialAccount[]) => void;
    onTransactions: (transactions: Transaction[]) => void;
    onLoans: (loans: Loan[]) => void;
    onSubscriptions: (subscriptions: Subscription[]) => void;
    onBudgets: (budgets: CategoryBudget[]) => void;
    onInitialLoaded: () => void;
  }
) {
  const loadedKeys = new Set<string>();
  let initialNotified = false;
  const notifyReadyOnce = () => {
    if (initialNotified) return;
    initialNotified = true;
    callbacks.onInitialLoaded();
  };
  const markLoaded = (key: string) => {
    loadedKeys.add(key);
    if (loadedKeys.size >= 6) {
      notifyReadyOnce();
    }
  };
  // Never leave the user blocked on a syncing spinner if one listener is slow/offline
  const fallbackTimer = window.setTimeout(notifyReadyOnce, 900);

  const userPath = `users/${userId}`;
  const unsubUser = onSnapshot(
    doc(db, 'users', userId),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        const rawSec = d.securitySettings;
        const securitySettings: SecuritySettings =
          rawSec && typeof rawSec === 'object'
            ? {
                pinEnabled: Boolean(rawSec.pinEnabled),
                inactivityMinutes: Math.min(
                  120,
                  Math.max(1, Number(rawSec.inactivityMinutes ?? 15))
                ),
                ...(typeof rawSec.pinHash === 'string' && rawSec.pinHash
                  ? { pinHash: rawSec.pinHash }
                  : {}),
              }
            : { ...DEFAULT_SECURITY_SETTINGS };

        const rawRep = d.weeklyReportSettings;
        const weeklyReportSettings: WeeklyReportSettings =
          rawRep && typeof rawRep === 'object'
            ? {
                enabled: rawRep.enabled !== false,
                browserNotifications: rawRep.browserNotifications !== false,
                autoOpenOnMonday: rawRep.autoOpenOnMonday !== false,
                ...(typeof rawRep.lastDeliveredWeekKey === 'string' &&
                rawRep.lastDeliveredWeekKey
                  ? { lastDeliveredWeekKey: rawRep.lastDeliveredWeekKey }
                  : {}),
                ...(typeof rawRep.recipientEmail === 'string' &&
                rawRep.recipientEmail
                  ? { recipientEmail: rawRep.recipientEmail }
                  : {}),
              }
            : { ...DEFAULT_WEEKLY_REPORT_SETTINGS };

        const rawGoals = Array.isArray(d.goals) ? d.goals : [];
        const goals: SavingsGoal[] = rawGoals
          .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object'))
          .slice(0, 20)
          .map((g) => ({
            id: String(g.id ?? `goal-${Date.now()}`),
            name: String(g.name ?? 'Meta'),
            targetAmount: Math.max(0.01, Number(g.targetAmount ?? 0)),
            currentAmount: Math.max(0, Number(g.currentAmount ?? 0)),
            ...(g.accountId ? { accountId: String(g.accountId) } : {}),
            ...(g.targetDate ? { targetDate: String(g.targetDate) } : {}),
            color: String(g.color ?? '#4F46E5'),
          }));

        const rawAlerts =
          d.alertSettings && typeof d.alertSettings === 'object'
            ? d.alertSettings
            : {};
        const alertSettings: AlertSettings = {
          daysBeforeDue: Math.min(
            60,
            Math.max(1, Number(rawAlerts.daysBeforeDue ?? 7))
          ),
          enableLiquidityRiskAlert:
            rawAlerts.enableLiquidityRiskAlert !== false,
          maxDebtToIncomePct: Math.min(
            100,
            Math.max(1, Number(rawAlerts.maxDebtToIncomePct ?? 35))
          ),
          enableBudgetAlerts: Boolean(rawAlerts.enableBudgetAlerts),
          enableLoanPushNotifications:
            rawAlerts.enableLoanPushNotifications !== false,
          notifyOverdueLoansPush: rawAlerts.notifyOverdueLoansPush !== false,
        };

        const exchangeRates = sanitizeExchangeRates(d.exchangeRates);

        const rawTemplates = Array.isArray(d.quickTemplates) ? d.quickTemplates : [];
        const quickTemplates: QuickTemplate[] = rawTemplates
          .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
          .slice(0, 20)
          .map((t) => ({
            id: String(t.id ?? `tpl-${Date.now()}`),
            name: String(t.name ?? 'Plantilla'),
            description: String(t.description ?? ''),
            amount: Math.max(0.01, Number(t.amount ?? 1)),
            type: t.type === 'income' ? 'income' : 'expense',
            category: (t.category as TransactionCategory) ?? 'Otros Gastos',
            ...(t.accountId ? { accountId: String(t.accountId) } : {}),
            ...(isValidCurr(t.currency) ? { currency: t.currency } : {}),
            ...(t.notes ? { notes: String(t.notes) } : {}),
            ...(Array.isArray(t.tags)
              ? { tags: t.tags.map((x) => String(x)).filter(Boolean).slice(0, 10) }
              : {}),
          }));

        const rawRules = Array.isArray(d.recurringRules) ? d.recurringRules : [];
        const recurringRules: RecurringRule[] = rawRules
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .slice(0, 30)
          .map((r) => ({
            id: String(r.id ?? `rec-${Date.now()}`),
            name: String(r.name ?? 'Recurrente'),
            description: String(r.description ?? ''),
            amount: Math.max(0.01, Number(r.amount ?? 1)),
            type: r.type === 'income' ? 'income' : 'expense',
            category: (r.category as TransactionCategory) ?? 'Otros Gastos',
            accountId: String(r.accountId ?? ''),
            cycle:
              r.cycle === 'weekly' || r.cycle === 'biweekly'
                ? (r.cycle as RecurringCycle)
                : 'monthly',
            billingDay: Math.min(31, Math.max(1, Number(r.billingDay ?? 1))),
            nextRunDate: String(r.nextRunDate ?? ''),
            autoRun: r.autoRun !== false,
            status: r.status === 'paused' ? 'paused' : 'active',
            ...(r.lastRunDate ? { lastRunDate: String(r.lastRunDate) } : {}),
            ...(isValidCurr(r.currency) ? { currency: r.currency } : {}),
            ...(r.notes ? { notes: String(r.notes) } : {}),
            ...(Array.isArray(r.tags)
              ? { tags: r.tags.map((x) => String(x)).filter(Boolean).slice(0, 10) }
              : {}),
          }));

        const customCategories = sanitizeCustomCategories(d.customCategories);
        const categorizationRules = sanitizeCategorizationRules(
          d.categorizationRules
        );

        callbacks.onWorkspace(
          {
            currency: isValidCurr(d.currency) ? d.currency : 'USD',
            ...(exchangeRates ? { exchangeRates } : {}),
            alertSettings,
            dismissedAlertIds: Array.isArray(d.dismissedAlertIds)
              ? d.dismissedAlertIds
              : [],
            goals,
            quickTemplates,
            recurringRules,
            customCategories,
            categorizationRules,
            securitySettings,
            weeklyReportSettings,
          },
          true
        );
      } else {
        callbacks.onWorkspace(
          {
            currency: 'USD',
            alertSettings: {
              daysBeforeDue: 7,
              enableLiquidityRiskAlert: true,
              maxDebtToIncomePct: 35,
              enableBudgetAlerts: false,
              enableLoanPushNotifications: true,
              notifyOverdueLoansPush: true,
            },
            dismissedAlertIds: [],
            goals: [],
            quickTemplates: [],
            recurringRules: [],
            customCategories: [],
            categorizationRules: [],
            securitySettings: { ...DEFAULT_SECURITY_SETTINGS },
            weeklyReportSettings: { ...DEFAULT_WEEKLY_REPORT_SETTINGS },
          },
          false
        );
      }
      markLoaded('user');
    },
    (err) => handleFirestoreError(err, OperationType.GET, userPath)
  );

  const accPath = `users/${userId}/accounts`;
  const unsubAcc = onSnapshot(
    collection(db, 'users', userId, 'accounts'),
    (snap) => {
      const list: FinancialAccount[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: String(d.name ?? ''),
          type: d.type ?? 'bank',
          balance: Number(d.balance ?? 0),
          initialBalance: Number(d.initialBalance ?? d.balance ?? 0),
          institution: d.institution ? String(d.institution) : undefined,
          accentColor: String(d.accentColor ?? '#10B981'),
          active: d.active !== false,
          ...(isValidCurr(d.currency) ? { currency: d.currency } : {}),
        };
      });
      callbacks.onAccounts(list);
      markLoaded('accounts');
    },
    (err) => handleFirestoreError(err, OperationType.LIST, accPath)
  );

  const txPath = `users/${userId}/transactions`;
  const unsubTx = onSnapshot(
    collection(db, 'users', userId, 'transactions'),
    (snap) => {
      const list: Transaction[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          date: String(d.date ?? ''),
          description: String(d.description ?? ''),
          amount: Number(d.amount ?? 0),
          type: d.type === 'income' ? 'income' : 'expense',
          category: d.category as TransactionCategory,
          accountId: d.accountId ? String(d.accountId) : undefined,
          ...(isValidCurr(d.currency) ? { currency: d.currency } : {}),
          recurring: Boolean(d.recurring),
          loanId: d.loanId ? String(d.loanId) : undefined,
          subscriptionId: d.subscriptionId ? String(d.subscriptionId) : undefined,
          ...(d.isTransfer ? { isTransfer: true } : {}),
          ...(d.transferGroupId ? { transferGroupId: String(d.transferGroupId) } : {}),
          ...(d.transferAccountId ? { transferAccountId: String(d.transferAccountId) } : {}),
          notes: d.notes ? String(d.notes) : undefined,
          tags: Array.isArray(d.tags)
            ? d.tags.map((t) => String(t)).filter(Boolean).slice(0, 10)
            : undefined,
          ...(sanitizeSafeImageDataUrl(d.receiptDataUrl)
            ? { receiptDataUrl: sanitizeSafeImageDataUrl(d.receiptDataUrl) }
            : {}),
        };
      });
      callbacks.onTransactions(list);
      markLoaded('transactions');
    },
    (err) => handleFirestoreError(err, OperationType.LIST, txPath)
  );

  const loanPath = `users/${userId}/loans`;
  const unsubLoans = onSnapshot(
    collection(db, 'users', userId, 'loans'),
    (snap) => {
      const list: Loan[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title ?? ''),
          counterparty: String(d.counterparty ?? ''),
          direction: d.direction === 'granted' ? 'granted' : 'received',
          principalAmount: Number(d.principalAmount ?? 0),
          annualInterestRate: Number(d.annualInterestRate ?? 0),
          termCount: Number(d.termCount ?? 1),
          frequency: d.frequency ?? 'monthly',
          amortizationType: d.amortizationType ?? 'simple',
          startDate: String(d.startDate ?? ''),
          firstPaymentDate: String(d.firstPaymentDate ?? ''),
          graceDays: Number(d.graceDays ?? 0),
          category: String(d.category ?? 'Préstamos'),
          ...(isValidCurr(d.currency) ? { currency: d.currency } : {}),
          notes: d.notes ? String(d.notes) : undefined,
          phone: d.phone ? String(d.phone) : undefined,
          tags: Array.isArray(d.tags)
            ? d.tags.map((t) => String(t)).filter(Boolean).slice(0, 10)
            : undefined,
          ...(sanitizeSafeImageDataUrl(d.receiptDataUrl)
            ? { receiptDataUrl: sanitizeSafeImageDataUrl(d.receiptDataUrl) }
            : {}),
          extraPrepaymentsTotal: Number(d.extraPrepaymentsTotal ?? 0),
          installments: Array.isArray(d.installments)
            ? d.installments.map((inst) => ({
                ...inst,
                payments: Array.isArray(inst?.payments)
                  ? inst.payments.map((p: Record<string, unknown>) => ({
                      ...p,
                      ...(sanitizeSafeImageDataUrl(p?.receiptDataUrl)
                        ? { receiptDataUrl: sanitizeSafeImageDataUrl(p?.receiptDataUrl) }
                        : { receiptDataUrl: undefined }),
                    }))
                  : [],
              }))
            : [],
        };
      });
      callbacks.onLoans(list);
      markLoaded('loans');
    },
    (err) => handleFirestoreError(err, OperationType.LIST, loanPath)
  );

  const subPath = `users/${userId}/subscriptions`;
  const unsubSubs = onSnapshot(
    collection(db, 'users', userId, 'subscriptions'),
    (snap) => {
      const list: Subscription[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: String(d.name ?? ''),
          provider: String(d.provider ?? ''),
          amount: Number(d.amount ?? 0),
          cycle: d.cycle ?? 'monthly',
          billingDay: Number(d.billingDay ?? 1),
          nextBillingDate: String(d.nextBillingDate ?? ''),
          accountId: String(d.accountId ?? ''),
          category: (d.category as TransactionCategory) ?? 'Suscripciones',
          autoDebit: Boolean(d.autoDebit),
          status: (d.status as SubscriptionStatus) ?? 'active',
          lastDebitedDate: d.lastDebitedDate
            ? String(d.lastDebitedDate)
            : undefined,
          notes: d.notes ? String(d.notes) : undefined,
        };
      });
      callbacks.onSubscriptions(list);
      markLoaded('subscriptions');
    },
    (err) => handleFirestoreError(err, OperationType.LIST, subPath)
  );

  const budPath = `users/${userId}/budgets`;
  const unsubBud = onSnapshot(
    collection(db, 'users', userId, 'budgets'),
    (snap) => {
      const list: CategoryBudget[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          category: d.category as TransactionCategory,
          monthlyLimit: Number(d.monthlyLimit ?? 0),
        };
      });
      callbacks.onBudgets(list);
      markLoaded('budgets');
    },
    (err) => handleFirestoreError(err, OperationType.LIST, budPath)
  );

  return () => {
    window.clearTimeout(fallbackTimer);
    unsubUser();
    unsubAcc();
    unsubTx();
    unsubLoans();
    unsubSubs();
    unsubBud();
  };
}

export async function ensureWorkspaceDoc(
  userId: string,
  state: Pick<
    FinanceState,
    | 'currency'
    | 'exchangeRates'
    | 'alertSettings'
    | 'dismissedAlertIds'
    | 'goals'
    | 'quickTemplates'
    | 'recurringRules'
    | 'customCategories'
    | 'categorizationRules'
    | 'securitySettings'
    | 'weeklyReportSettings'
  >
) {
  const path = `users/${userId}`;
  const cleanAlertSettings: AlertSettings = {
    daysBeforeDue: Math.min(
      60,
      Math.max(1, Number(state.alertSettings?.daysBeforeDue ?? 7))
    ),
    enableLiquidityRiskAlert:
      state.alertSettings?.enableLiquidityRiskAlert !== false,
    maxDebtToIncomePct: Math.min(
      100,
      Math.max(1, Number(state.alertSettings?.maxDebtToIncomePct ?? 35))
    ),
    enableBudgetAlerts: Boolean(state.alertSettings?.enableBudgetAlerts),
    enableLoanPushNotifications:
      state.alertSettings?.enableLoanPushNotifications !== false,
    notifyOverdueLoansPush:
      state.alertSettings?.notifyOverdueLoansPush !== false,
  };

  const payload: Record<string, unknown> = {
    uid: userId,
    currency: isValidCurr(state.currency) ? state.currency : 'USD',
    alertSettings: cleanAlertSettings,
    dismissedAlertIds: state.dismissedAlertIds.slice(0, 200),
    updatedAt: serverTimestamp(),
  };

  const cleanRates = sanitizeExchangeRates(state.exchangeRates);
  if (cleanRates) {
    payload.exchangeRates = cleanRates;
  }

  if (Array.isArray(state.goals)) {
    payload.goals = state.goals.slice(0, 20).map((g) => ({
      id: g.id.slice(0, 80),
      name: g.name.slice(0, 80),
      targetAmount: Math.max(0.01, Number(g.targetAmount)),
      currentAmount: Math.max(0, Number(g.currentAmount)),
      color: g.color.slice(0, 24),
      ...(g.accountId ? { accountId: g.accountId.slice(0, 128) } : {}),
      ...(g.targetDate ? { targetDate: g.targetDate.slice(0, 16) } : {}),
    }));
  }

  if (Array.isArray(state.quickTemplates)) {
    payload.quickTemplates = state.quickTemplates.slice(0, 20).map((t) => ({
      id: t.id.slice(0, 80),
      name: t.name.slice(0, 60),
      description: t.description.slice(0, 140),
      amount: Math.max(0.01, Number(t.amount)),
      type: t.type,
      category: t.category.slice(0, 60),
      ...(t.accountId ? { accountId: t.accountId.slice(0, 128) } : {}),
      ...(t.currency ? { currency: t.currency } : {}),
      ...(t.notes?.trim() ? { notes: t.notes.trim().slice(0, 250) } : {}),
      ...(sanitizeTags(t.tags).length > 0 ? { tags: sanitizeTags(t.tags) } : {}),
    }));
  }

  if (Array.isArray(state.recurringRules)) {
    payload.recurringRules = state.recurringRules.slice(0, 30).map((r) => ({
      id: r.id.slice(0, 80),
      name: r.name.slice(0, 80),
      description: r.description.slice(0, 140),
      amount: Math.max(0.01, Number(r.amount)),
      type: r.type,
      category: r.category.slice(0, 60),
      accountId: r.accountId.slice(0, 128),
      cycle: r.cycle,
      billingDay: Math.min(31, Math.max(1, Math.floor(Number(r.billingDay) || 1))),
      nextRunDate: r.nextRunDate.slice(0, 16),
      autoRun: Boolean(r.autoRun),
      status: r.status,
      ...(r.lastRunDate ? { lastRunDate: r.lastRunDate.slice(0, 16) } : {}),
      ...(r.currency ? { currency: r.currency } : {}),
      ...(r.notes?.trim() ? { notes: r.notes.trim().slice(0, 250) } : {}),
      ...(sanitizeTags(r.tags).length > 0 ? { tags: sanitizeTags(r.tags) } : {}),
    }));
  }

  if (Array.isArray(state.customCategories)) {
    payload.customCategories = sanitizeCustomCategories(state.customCategories);
  }

  if (Array.isArray(state.categorizationRules)) {
    payload.categorizationRules = sanitizeCategorizationRules(
      state.categorizationRules
    );
  }

  if (state.securitySettings) {
    const cleanSec: Record<string, unknown> = {
      pinEnabled: Boolean(state.securitySettings.pinEnabled),
      inactivityMinutes: Math.min(
        120,
        Math.max(1, Number(state.securitySettings.inactivityMinutes || 15))
      ),
    };
    if (state.securitySettings.pinHash?.trim()) {
      cleanSec.pinHash = state.securitySettings.pinHash.trim().slice(0, 128);
    }
    payload.securitySettings = cleanSec;
  }

  if (state.weeklyReportSettings) {
    const cleanRep: Record<string, unknown> = {
      enabled: Boolean(state.weeklyReportSettings.enabled),
      browserNotifications: Boolean(
        state.weeklyReportSettings.browserNotifications
      ),
      autoOpenOnMonday: Boolean(state.weeklyReportSettings.autoOpenOnMonday),
    };
    if (state.weeklyReportSettings.lastDeliveredWeekKey?.trim()) {
      cleanRep.lastDeliveredWeekKey =
        state.weeklyReportSettings.lastDeliveredWeekKey.trim().slice(0, 16);
    }
    if (state.weeklyReportSettings.recipientEmail?.trim()) {
      cleanRep.recipientEmail = state.weeklyReportSettings.recipientEmail
        .trim()
        .slice(0, 120);
    }
    payload.weeklyReportSettings = cleanRep;
  }

  try {
    await setDoc(doc(db, 'users', userId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveAccountToFirestore(
  userId: string,
  account: FinancialAccount,
  isNew: boolean
) {
  const path = `users/${userId}/accounts/${account.id}`;
  const payload: Record<string, unknown> = {
    ownerId: userId,
    name: account.name.slice(0, 80),
    type: account.type,
    balance: Number(account.balance),
    initialBalance: Number(account.initialBalance ?? account.balance),
    accentColor: account.accentColor.slice(0, 24),
    active: account.active !== false,
    updatedAt: serverTimestamp(),
  };
  if (account.institution?.trim()) {
    payload.institution = account.institution.trim().slice(0, 80);
  } else if (!isNew) {
    payload.institution = deleteField();
  }
  if (account.currency) {
    payload.currency = account.currency;
  } else if (!isNew) {
    payload.currency = deleteField();
  }

  try {
    if (isNew) {
      payload.createdAt = serverTimestamp();
      await setDoc(doc(db, 'users', userId, 'accounts', account.id), payload);
    } else {
      delete payload.ownerId;
      await updateDoc(doc(db, 'users', userId, 'accounts', account.id), payload);
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function updateAccountBalanceFirestore(
  userId: string,
  accountId: string,
  newBalance: number
) {
  const path = `users/${userId}/accounts/${accountId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'accounts', accountId), {
      balance: Number(newBalance),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAccountFirestore(userId: string, accountId: string) {
  const path = `users/${userId}/accounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'accounts', accountId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function sanitizeTags(tags?: string[]): string[] {
  if (!Array.isArray(tags)) return [];
  return Array.from(
    new Set(
      tags
        .map((t) => t.trim().slice(0, 32))
        .filter((t) => t.length > 0)
    )
  ).slice(0, 10);
}

export async function createTransactionFirestore(
  userId: string,
  tx: Transaction
) {
  const path = `users/${userId}/transactions/${tx.id}`;
  const payload: Record<string, unknown> = {
    ownerId: userId,
    date: tx.date.slice(0, 16),
    description: tx.description.slice(0, 140),
    amount: Math.max(0.01, Number(tx.amount)),
    type: tx.type,
    category: tx.category.slice(0, 60),
    recurring: Boolean(tx.recurring),
    createdAt: serverTimestamp(),
  };
  if (tx.accountId) payload.accountId = tx.accountId.slice(0, 128);
  if (tx.currency) payload.currency = tx.currency;
  if (tx.loanId) payload.loanId = tx.loanId.slice(0, 128);
  if (tx.subscriptionId) payload.subscriptionId = tx.subscriptionId.slice(0, 128);
  if (tx.isTransfer) payload.isTransfer = true;
  if (tx.transferGroupId) payload.transferGroupId = tx.transferGroupId.slice(0, 128);
  if (tx.transferAccountId) payload.transferAccountId = tx.transferAccountId.slice(0, 128);
  if (tx.notes?.trim()) payload.notes = tx.notes.trim().slice(0, 250);
  const cleanTags = sanitizeTags(tx.tags);
  if (cleanTags.length > 0) payload.tags = cleanTags;
  const cleanReceipt = sanitizeSafeImageDataUrl(tx.receiptDataUrl);
  if (cleanReceipt) {
    payload.receiptDataUrl = cleanReceipt;
  }

  try {
    await setDoc(doc(db, 'users', userId, 'transactions', tx.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTransactionFirestore(
  userId: string,
  tx: Transaction
) {
  const path = `users/${userId}/transactions/${tx.id}`;
  const payload: Record<string, unknown> = {
    date: tx.date.slice(0, 16),
    description: tx.description.slice(0, 140),
    amount: Math.max(0.01, Number(tx.amount)),
    type: tx.type,
    category: tx.category.slice(0, 60),
    recurring: Boolean(tx.recurring),
    updatedAt: serverTimestamp(),
  };
  if (tx.accountId) {
    payload.accountId = tx.accountId.slice(0, 128);
  } else {
    payload.accountId = deleteField();
  }
  if (tx.currency) {
    payload.currency = tx.currency;
  } else {
    payload.currency = deleteField();
  }
  if (tx.notes?.trim()) {
    payload.notes = tx.notes.trim().slice(0, 250);
  } else {
    payload.notes = deleteField();
  }
  const cleanTags = sanitizeTags(tx.tags);
  if (cleanTags.length > 0) {
    payload.tags = cleanTags;
  } else {
    payload.tags = deleteField();
  }
  const cleanReceipt = sanitizeSafeImageDataUrl(tx.receiptDataUrl);
  if (cleanReceipt) {
    payload.receiptDataUrl = cleanReceipt;
  } else {
    payload.receiptDataUrl = deleteField();
  }

  try {
    await updateDoc(doc(db, 'users', userId, 'transactions', tx.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionFirestore(userId: string, txId: string) {
  const path = `users/${userId}/transactions/${txId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'transactions', txId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveLoanFirestore(
  userId: string,
  loan: Loan,
  isNew: boolean
) {
  const path = `users/${userId}/loans/${loan.id}`;
  const cleanInstallments = loan.installments.slice(0, 360).map((inst) => {
    const cleanInst: Record<string, unknown> = {
      id: inst.id,
      installmentNumber: Number(inst.installmentNumber),
      dueDate: String(inst.dueDate),
      principal: Number(inst.principal),
      interest: Number(inst.interest),
      totalAmount: Number(inst.totalAmount),
      paidAmount: Number(inst.paidAmount),
      remainingBalanceAfter: Number(inst.remainingBalanceAfter ?? 0),
      status: inst.status,
      payments: Array.isArray(inst.payments)
        ? inst.payments.map((p) => {
            const cleanPayReceipt = sanitizeSafeImageDataUrl(p.receiptDataUrl);
            return {
              id: p.id,
              date: p.date,
              amount: Number(p.amount),
              ...(p.accountId ? { accountId: p.accountId } : {}),
              ...(p.note ? { note: p.note } : {}),
              ...(cleanPayReceipt ? { receiptDataUrl: cleanPayReceipt } : {}),
            };
          })
        : [],
    };
    if (inst.paidDate) cleanInst.paidDate = inst.paidDate;
    return cleanInst;
  });

  try {
    if (isNew) {
      const payload: Record<string, unknown> = {
        ownerId: userId,
        title: loan.title.slice(0, 100),
        counterparty: loan.counterparty.slice(0, 100),
        direction: loan.direction,
        principalAmount: Number(loan.principalAmount),
        annualInterestRate: Number(loan.annualInterestRate),
        termCount: Number(loan.termCount),
        frequency: loan.frequency,
        amortizationType: loan.amortizationType,
        startDate: loan.startDate.slice(0, 16),
        firstPaymentDate: loan.firstPaymentDate.slice(0, 16),
        graceDays: Number(loan.graceDays),
        category: loan.category.slice(0, 60),
        extraPrepaymentsTotal: Number(loan.extraPrepaymentsTotal ?? 0),
        installments: cleanInstallments,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (loan.currency) {
        payload.currency = loan.currency;
      }
      if (loan.notes?.trim()) {
        payload.notes = loan.notes.trim().slice(0, 250);
      }
      if (loan.phone?.trim()) {
        payload.phone = loan.phone.trim().slice(0, 32);
      }
      const cleanLoanTags = sanitizeTags(loan.tags);
      if (cleanLoanTags.length > 0) {
        payload.tags = cleanLoanTags;
      }
      const cleanLoanReceipt = sanitizeSafeImageDataUrl(loan.receiptDataUrl);
      if (cleanLoanReceipt) {
        payload.receiptDataUrl = cleanLoanReceipt;
      }
      await setDoc(doc(db, 'users', userId, 'loans', loan.id), payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        title: loan.title.slice(0, 100),
        counterparty: loan.counterparty.slice(0, 100),
        direction: loan.direction,
        principalAmount: Number(loan.principalAmount),
        annualInterestRate: Number(loan.annualInterestRate),
        termCount: Number(loan.termCount),
        frequency: loan.frequency,
        amortizationType: loan.amortizationType,
        firstPaymentDate: loan.firstPaymentDate.slice(0, 16),
        graceDays: Number(loan.graceDays),
        category: loan.category.slice(0, 60),
        installments: cleanInstallments,
        extraPrepaymentsTotal: Number(loan.extraPrepaymentsTotal ?? 0),
        updatedAt: serverTimestamp(),
      };
      if (loan.currency) {
        updatePayload.currency = loan.currency;
      } else {
        updatePayload.currency = deleteField();
      }
      if (loan.notes?.trim()) {
        updatePayload.notes = loan.notes.trim().slice(0, 250);
      } else {
        updatePayload.notes = deleteField();
      }
      if (loan.phone?.trim()) {
        updatePayload.phone = loan.phone.trim().slice(0, 32);
      } else {
        updatePayload.phone = deleteField();
      }
      const cleanLoanTags = sanitizeTags(loan.tags);
      if (cleanLoanTags.length > 0) {
        updatePayload.tags = cleanLoanTags;
      } else {
        updatePayload.tags = deleteField();
      }
      const cleanLoanReceipt = sanitizeSafeImageDataUrl(loan.receiptDataUrl);
      if (cleanLoanReceipt) {
        updatePayload.receiptDataUrl = cleanLoanReceipt;
      } else {
        updatePayload.receiptDataUrl = deleteField();
      }
      await updateDoc(doc(db, 'users', userId, 'loans', loan.id), updatePayload);
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function deleteLoanFirestore(userId: string, loanId: string) {
  const path = `users/${userId}/loans/${loanId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'loans', loanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function getBudgetDocId(category: string): string {
  const slug = category
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  if (slug) return slug;
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return `cat-${hash.toString(36)}`;
}

export async function saveBudgetFirestore(
  userId: string,
  category: TransactionCategory,
  monthlyLimit: number
) {
  const safeId = getBudgetDocId(category);
  const path = `users/${userId}/budgets/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'budgets', safeId), {
      ownerId: userId,
      category: category.slice(0, 60),
      monthlyLimit: Math.max(0, Number(monthlyLimit)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteBudgetFirestore(
  userId: string,
  category: TransactionCategory
) {
  const safeId = getBudgetDocId(category);
  const path = `users/${userId}/budgets/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'budgets', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveSubscriptionFirestore(
  userId: string,
  sub: Subscription,
  isNew: boolean
) {
  const path = `users/${userId}/subscriptions/${sub.id}`;
  const payload: Record<string, unknown> = {
    ownerId: userId,
    name: sub.name.slice(0, 80),
    provider: sub.provider.slice(0, 80),
    amount: Math.max(0.01, Number(sub.amount)),
    cycle: sub.cycle,
    billingDay: Math.min(31, Math.max(1, Math.floor(Number(sub.billingDay) || 1))),
    nextBillingDate: sub.nextBillingDate.slice(0, 16),
    accountId: sub.accountId.slice(0, 128),
    category: sub.category.slice(0, 60),
    autoDebit: Boolean(sub.autoDebit),
    status: sub.status,
    updatedAt: serverTimestamp(),
  };

  if (sub.notes?.trim()) {
    payload.notes = sub.notes.trim().slice(0, 250);
  } else if (!isNew) {
    payload.notes = deleteField();
  }

  try {
    if (isNew) {
      if (sub.lastDebitedDate) {
        payload.lastDebitedDate = sub.lastDebitedDate.slice(0, 16);
      }
      payload.createdAt = serverTimestamp();
      await setDoc(doc(db, 'users', userId, 'subscriptions', sub.id), payload);
    } else {
      delete payload.ownerId;
      await updateDoc(doc(db, 'users', userId, 'subscriptions', sub.id), payload);
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
  }
}

export async function updateSubscriptionScheduleFirestore(
  userId: string,
  subscriptionId: string,
  nextBillingDate: string,
  lastDebitedDate: string
) {
  const path = `users/${userId}/subscriptions/${subscriptionId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'subscriptions', subscriptionId), {
      nextBillingDate: nextBillingDate.slice(0, 16),
      lastDebitedDate: lastDebitedDate.slice(0, 16),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateSubscriptionFlagsFirestore(
  userId: string,
  subscriptionId: string,
  fields: Pick<Subscription, 'status' | 'autoDebit' | 'accountId'>
) {
  const path = `users/${userId}/subscriptions/${subscriptionId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'subscriptions', subscriptionId), {
      status: fields.status,
      autoDebit: Boolean(fields.autoDebit),
      accountId: fields.accountId.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSubscriptionFirestore(
  userId: string,
  subscriptionId: string
) {
  const path = `users/${userId}/subscriptions/${subscriptionId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'subscriptions', subscriptionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function clearUserCollectionsFirestore(userId: string) {
  const path = `users/${userId}`;
  try {
    const subcols = [
      'accounts',
      'transactions',
      'loans',
      'subscriptions',
      'budgets',
    ] as const;
    const refs: ReturnType<typeof doc>[] = [];
    for (const colName of subcols) {
      const snap = await getDocs(collection(db, 'users', userId, colName));
      snap.docs.forEach((d) => refs.push(d.ref));
    }
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedUserWorkspaceFirestore(
  userId: string,
  seed: FinanceState
) {
  const path = `users/${userId}`;
  try {
    await clearUserCollectionsFirestore(userId);
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'users', userId),
      {
        uid: userId,
        currency: seed.currency,
        alertSettings: {
          daysBeforeDue: Math.min(
            60,
            Math.max(1, Number(seed.alertSettings?.daysBeforeDue ?? 7))
          ),
          enableLiquidityRiskAlert:
            seed.alertSettings?.enableLiquidityRiskAlert !== false,
          maxDebtToIncomePct: Math.min(
            100,
            Math.max(1, Number(seed.alertSettings?.maxDebtToIncomePct ?? 35))
          ),
          enableBudgetAlerts: Boolean(seed.alertSettings?.enableBudgetAlerts),
          enableLoanPushNotifications:
            seed.alertSettings?.enableLoanPushNotifications !== false,
          notifyOverdueLoansPush:
            seed.alertSettings?.notifyOverdueLoansPush !== false,
        },
        dismissedAlertIds: [],
        goals: Array.isArray(seed.goals) ? seed.goals.slice(0, 20) : [],
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    for (const acc of seed.accounts) {
      const payload: Record<string, unknown> = {
        ownerId: userId,
        name: acc.name.slice(0, 80),
        type: acc.type,
        balance: Number(acc.balance),
        initialBalance: Number(acc.initialBalance ?? acc.balance),
        accentColor: acc.accentColor.slice(0, 24),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (acc.institution) payload.institution = acc.institution.slice(0, 80);
      if (acc.currency) payload.currency = acc.currency;
      batch.set(doc(db, 'users', userId, 'accounts', acc.id), payload);
    }

    for (const tx of seed.transactions) {
      const payload: Record<string, unknown> = {
        ownerId: userId,
        date: tx.date.slice(0, 16),
        description: tx.description.slice(0, 140),
        amount: Math.max(0.01, Number(tx.amount)),
        type: tx.type,
        category: tx.category.slice(0, 60),
        recurring: Boolean(tx.recurring),
        createdAt: serverTimestamp(),
      };
      if (tx.accountId) payload.accountId = tx.accountId.slice(0, 128);
      if (tx.currency) payload.currency = tx.currency;
      if (tx.loanId) payload.loanId = tx.loanId.slice(0, 128);
      if (tx.isTransfer) payload.isTransfer = true;
      if (tx.transferGroupId) payload.transferGroupId = tx.transferGroupId.slice(0, 128);
      if (tx.transferAccountId) payload.transferAccountId = tx.transferAccountId.slice(0, 128);
      if (tx.notes?.trim()) payload.notes = tx.notes.trim().slice(0, 250);
      const cleanTxTags = sanitizeTags(tx.tags);
      if (cleanTxTags.length > 0) payload.tags = cleanTxTags;
      const cleanTxReceipt = sanitizeSafeImageDataUrl(tx.receiptDataUrl);
      if (cleanTxReceipt) {
        payload.receiptDataUrl = cleanTxReceipt;
      }
      batch.set(doc(db, 'users', userId, 'transactions', tx.id), payload);
    }

    for (const loan of seed.loans) {
      const payload: Record<string, unknown> = {
        ownerId: userId,
        title: loan.title.slice(0, 100),
        counterparty: loan.counterparty.slice(0, 100),
        direction: loan.direction,
        principalAmount: Number(loan.principalAmount),
        annualInterestRate: Number(loan.annualInterestRate),
        termCount: Number(loan.termCount),
        frequency: loan.frequency,
        amortizationType: loan.amortizationType,
        startDate: loan.startDate.slice(0, 16),
        firstPaymentDate: loan.firstPaymentDate.slice(0, 16),
        graceDays: Number(loan.graceDays),
        category: loan.category.slice(0, 60),
        extraPrepaymentsTotal: Number(loan.extraPrepaymentsTotal ?? 0),
        installments: loan.installments.slice(0, 360),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (loan.currency) payload.currency = loan.currency;
      if (loan.notes) payload.notes = loan.notes.slice(0, 250);
      if (loan.phone) payload.phone = loan.phone.slice(0, 32);
      const cleanLoanTags = sanitizeTags(loan.tags);
      if (cleanLoanTags.length > 0) payload.tags = cleanLoanTags;
      const cleanSeedLoanReceipt = sanitizeSafeImageDataUrl(loan.receiptDataUrl);
      if (cleanSeedLoanReceipt) {
        payload.receiptDataUrl = cleanSeedLoanReceipt;
      }
      payload.installments = (loan.installments ?? []).slice(0, 360).map((inst) => ({
        ...inst,
        payments: Array.isArray(inst.payments)
          ? inst.payments.map((p) => {
              const cleanPayReceipt = sanitizeSafeImageDataUrl(p.receiptDataUrl);
              return {
                id: p.id,
                date: p.date,
                amount: Number(p.amount),
                ...(p.accountId ? { accountId: p.accountId } : {}),
                ...(p.note ? { note: p.note } : {}),
                ...(cleanPayReceipt ? { receiptDataUrl: cleanPayReceipt } : {}),
              };
            })
          : [],
      }));
      batch.set(doc(db, 'users', userId, 'loans', loan.id), payload);
    }

    for (const sub of seed.subscriptions ?? []) {
      const payload: Record<string, unknown> = {
        ownerId: userId,
        name: sub.name.slice(0, 80),
        provider: sub.provider.slice(0, 80),
        amount: Math.max(0.01, Number(sub.amount)),
        cycle: sub.cycle,
        billingDay: Math.min(31, Math.max(1, Math.floor(Number(sub.billingDay) || 1))),
        nextBillingDate: sub.nextBillingDate.slice(0, 16),
        accountId: sub.accountId.slice(0, 128),
        category: sub.category.slice(0, 60),
        autoDebit: Boolean(sub.autoDebit),
        status: sub.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (sub.notes) payload.notes = sub.notes.slice(0, 250);
      if (sub.lastDebitedDate) {
        payload.lastDebitedDate = sub.lastDebitedDate.slice(0, 16);
      }
      batch.set(doc(db, 'users', userId, 'subscriptions', sub.id), payload);
    }

    for (const b of seed.budgets) {
      const safeId = getBudgetDocId(b.category);
      batch.set(doc(db, 'users', userId, 'budgets', safeId), {
        ownerId: userId,
        category: b.category.slice(0, 60),
        monthlyLimit: Math.max(0, Number(b.monthlyLimit)),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
