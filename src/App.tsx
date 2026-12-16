import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  ArrowRightLeft,
  BarChart3,
  CreditCard,
  Landmark,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth, authPersistenceReady, googleProvider } from './firebase';
import {
  clearUserCollectionsFirestore,
  createTransactionFirestore,
  DEFAULT_SECURITY_SETTINGS,
  DEFAULT_WEEKLY_REPORT_SETTINGS,
  deleteAccountFirestore,
  deleteBudgetFirestore,
  deleteLoanFirestore,
  deleteSubscriptionFirestore,
  deleteTransactionFirestore,
  ensureWorkspaceDoc,
  saveAccountToFirestore,
  saveBudgetFirestore,
  saveLoanFirestore,
  saveSubscriptionFirestore,
  seedUserWorkspaceFirestore,
  subscribeUserFinance,
  updateAccountBalanceFirestore,
  updateSubscriptionFlagsFirestore,
  updateSubscriptionScheduleFirestore,
  updateTransactionFirestore,
} from './services/firestoreSync';
import {
  ActiveView,
  AlertSettings,
  CategorizationRule,
  CategoryBudget,
  CurrencyCode,
  CustomCategory,
  ExchangeRates,
  FinancialAccount,
  FinanceState,
  Loan,
  LoanDirection,
  LoanInstallment,
  PaymentReceiptData,
  QuickTemplate,
  RecurringRule,
  SavingsGoal,
  SecuritySettings,
  Subscription,
  SubscriptionStatus,
  Transaction,
  TransactionCategory,
  TransactionType,
  WeeklyReportSettings,
} from './types/finance';
import { createSeedState } from './data/seedData';
import {
  advanceRecurringRuleDate,
  advanceSubscriptionDate,
  applyLoanPayment,
  buildAlerts,
  convertCurrency,
  formatCurrency,
  formatDateShort,
  getAccountCurrency,
  getLoanCurrency,
  getTodayISO,
  getTransactionCurrency,
  postponeLoanSchedule,
  roundMoney,
} from './utils/financeMath';
import {
  clearPinSessionStorage,
  recordUserActivity,
  setPinLockedInStorage,
  shouldLockByInactivity,
  verifySecurityPin,
} from './utils/securityPin';
import {
  buildWeeklyReportData,
  getMondayOfWeekISO,
  isMondayISO,
  sendWeeklyBrowserNotification,
} from './utils/weeklyReport';
import {
  deliverLoanDuePushNotifications,
  getLoanPushPermissionState,
  sendTestLoanPushNotification,
} from './utils/loanNotifications';
import { sanitizeSafeImageDataUrl } from './utils/imageCompress';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DashboardView } from './components/DashboardView';
import { AccountsView } from './components/AccountsView';
import { LoansView } from './components/LoansView';
import { SubscriptionsView } from './components/SubscriptionsView';
import { SubscriptionModal } from './components/SubscriptionModal';
import { TransactionsView } from './components/TransactionsView';
import {
  AnalyticsTab,
  ReportsAnalyticsView,
} from './components/ReportsAnalyticsView';
import { AlertsCalendarView } from './components/AlertsCalendarView';
import { BottomNavBar } from './components/BottomNavBar';
import { MoreSectionsModal } from './components/MoreSectionsModal';
import {
  NewLoanAccountImpact,
  NewLoanModal,
  PostponeLoanModal,
  RecordLoanPaymentModal,
} from './components/LoanModals';
import {
  DataBackupModal,
  NewTransactionModal,
} from './components/TransactionAndDataModals';
import {
  AccountModal,
  ReconcileAccountModal,
  TransferAccountsModal,
  TransferPayload,
} from './components/AccountModals';
import { CustomCategoriesModal } from './components/CustomCategoriesModal';
import { PinLockScreen } from './components/PinLockScreen';
import { SecurityAndReportsModal } from './components/SecurityAndReportsModal';
import { WeeklyReportModal } from './components/WeeklyReportModal';
import { PaymentReceiptModal } from './components/PaymentReceiptModal';
import { SavingsGoalModal } from './components/SavingsGoalModal';
import { ExchangeRatesModal } from './components/ExchangeRatesModal';
import { RecurringAndTemplatesModal } from './components/RecurringAndTemplatesModal';
import { BankStatementImportModal } from './components/BankStatementImportModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { BudgetsModal } from './components/BudgetsModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const THEME_KEY = 'kaudal-dark-mode-v1';
const LAST_UID_KEY = 'kaudal-last-uid-v1';
const CACHE_PREFIX = 'kaudal-cache-v1-';
const PENDING_REDIRECT_KEY = 'kaudal-auth-pending-redirect';

function markPendingRedirect() {
  try {
    const stamp = String(Date.now());
    sessionStorage.setItem(PENDING_REDIRECT_KEY, stamp);
    localStorage.setItem(PENDING_REDIRECT_KEY, stamp);
  } catch {
    // ignore
  }
}

function consumePendingRedirect(): boolean {
  let found = false;
  const now = Date.now();
  try {
    const sVal = Number(sessionStorage.getItem(PENDING_REDIRECT_KEY) || '0');
    if (sVal > 0 && now - sVal < 5 * 60 * 1000) found = true;
    sessionStorage.removeItem(PENDING_REDIRECT_KEY);
  } catch {
    // ignore
  }
  try {
    const lVal = Number(localStorage.getItem(PENDING_REDIRECT_KEY) || '0');
    if (lVal > 0 && now - lVal < 5 * 60 * 1000) found = true;
    localStorage.removeItem(PENDING_REDIRECT_KEY);
  } catch {
    // ignore
  }
  return found;
}

function clearPendingRedirect() {
  try {
    sessionStorage.removeItem(PENDING_REDIRECT_KEY);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(PENDING_REDIRECT_KEY);
  } catch {
    // ignore
  }
}

const EMPTY_STATE: FinanceState = {
  currency: 'USD',
  exchangeRates: undefined,
  accounts: [],
  transactions: [],
  loans: [],
  subscriptions: [],
  budgets: [],
  goals: [],
  quickTemplates: [],
  recurringRules: [],
  categorizationRules: [],
  customCategories: [],
  alertSettings: {
    daysBeforeDue: 7,
    enableLiquidityRiskAlert: true,
    maxDebtToIncomePct: 35,
    enableBudgetAlerts: false,
    enableLoanPushNotifications: true,
    notifyOverdueLoansPush: true,
  },
  dismissedAlertIds: [],
  securitySettings: DEFAULT_SECURITY_SETTINGS,
  weeklyReportSettings: DEFAULT_WEEKLY_REPORT_SETTINGS,
};

function readCachedState(uid: string): FinanceState | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FinanceState> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const rawAlerts = parsed.alertSettings;
    const safeCurr: CurrencyCode =
      parsed.currency === 'NIO' ? 'NIO' : 'USD';
    const safeAccounts = Array.isArray(parsed.accounts)
      ? parsed.accounts.filter((a) => Boolean(a && typeof a === 'object' && a.id))
      : [];
    const safeTransactions = Array.isArray(parsed.transactions)
      ? parsed.transactions
          .filter((t) => Boolean(t && typeof t === 'object' && t.id && t.date))
          .map((t) => ({
            ...t,
            description: String(t.description ?? ''),
            category: String(t.category ?? 'Otros Gastos') as TransactionCategory,
            amount: Number.isFinite(Number(t.amount)) ? Number(t.amount) : 0,
            receiptDataUrl: sanitizeSafeImageDataUrl(t.receiptDataUrl),
          }))
      : [];
    const safeLoans = Array.isArray(parsed.loans)
      ? parsed.loans
          .filter((l) => Boolean(l && typeof l === 'object' && l.id))
          .map((l) => ({
            ...l,
            title: String(l.title ?? ''),
            counterparty: String(l.counterparty ?? ''),
            receiptDataUrl: sanitizeSafeImageDataUrl(l.receiptDataUrl),
            installments: Array.isArray(l.installments)
              ? l.installments.map((inst) => ({
                  ...inst,
                  payments: Array.isArray(inst?.payments)
                    ? inst.payments.map((p) => ({
                        ...p,
                        receiptDataUrl: sanitizeSafeImageDataUrl(p?.receiptDataUrl),
                      }))
                    : [],
                }))
              : [],
          }))
      : [];
    return {
      currency: safeCurr,
      exchangeRates: parsed.exchangeRates,
      accounts: safeAccounts,
      transactions: safeTransactions,
      loans: safeLoans,
      subscriptions: Array.isArray(parsed.subscriptions)
        ? parsed.subscriptions.filter((s) => Boolean(s && typeof s === 'object' && s.id))
        : [],
      budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      quickTemplates: Array.isArray(parsed.quickTemplates)
        ? parsed.quickTemplates
        : [],
      recurringRules: Array.isArray(parsed.recurringRules)
        ? parsed.recurringRules
        : [],
      categorizationRules: Array.isArray(parsed.categorizationRules)
        ? parsed.categorizationRules
        : [],
      customCategories: Array.isArray(parsed.customCategories)
        ? parsed.customCategories
        : [],
      alertSettings: {
        daysBeforeDue: rawAlerts?.daysBeforeDue ?? 7,
        enableLiquidityRiskAlert: rawAlerts?.enableLiquidityRiskAlert !== false,
        maxDebtToIncomePct: rawAlerts?.maxDebtToIncomePct ?? 35,
        enableBudgetAlerts: Boolean(rawAlerts?.enableBudgetAlerts),
        enableLoanPushNotifications:
          rawAlerts?.enableLoanPushNotifications !== false,
        notifyOverdueLoansPush: rawAlerts?.notifyOverdueLoansPush !== false,
      },
      dismissedAlertIds: Array.isArray(parsed.dismissedAlertIds)
        ? parsed.dismissedAlertIds
        : [],
      securitySettings: parsed.securitySettings ?? DEFAULT_SECURITY_SETTINGS,
      weeklyReportSettings:
        parsed.weeklyReportSettings ?? DEFAULT_WEEKLY_REPORT_SETTINGS,
    };
  } catch {
    return null;
  }
}

function writeCachedState(uid: string, next: FinanceState) {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${uid}`, JSON.stringify(next));
    localStorage.setItem(LAST_UID_KEY, uid);
  } catch {
    // ignore storage quota errors
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(() => Boolean(auth.currentUser));
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [firestoreReady, setFirestoreReady] = useState(false);

  const bootUid = useMemo(() => {
    try {
      return auth.currentUser?.uid ?? localStorage.getItem(LAST_UID_KEY);
    } catch {
      return null;
    }
  }, []);

  const bootCachedState = useMemo(() => {
    try {
      return bootUid ? readCachedState(bootUid) : null;
    } catch {
      return null;
    }
  }, [bootUid]);

  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [exchangeRates, setExchangeRates] = useState<ExchangeRates | undefined>(
    undefined
  );
  const [alertSettings, setAlertSettings] = useState<AlertSettings>(
    EMPTY_STATE.alertSettings
  );
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);
  const [securitySettings, setSecuritySettings] = useState<SecuritySettings>(
    DEFAULT_SECURITY_SETTINGS
  );
  const [weeklyReportSettings, setWeeklyReportSettings] =
    useState<WeeklyReportSettings>(DEFAULT_WEEKLY_REPORT_SETTINGS);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [budgets, setBudgets] = useState<CategoryBudget[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [quickTemplates, setQuickTemplates] = useState<QuickTemplate[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [categorizationRules, setCategorizationRules] = useState<
    CategorizationRule[]
  >([]);
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>([]);

  const workspaceEnsuredRef = useRef<string | null>(null);
  const processedAutoDebitsRef = useRef<Set<string>>(new Set());
  const processedRecurringRef = useRef<Set<string>>(new Set());
  const mondayDeliveredRef = useRef<string | null>(null);

  const [isPinLocked, setIsPinLocked] = useState<boolean>(() => {
    if (!bootUid || !bootCachedState?.securitySettings) return false;
    return shouldLockByInactivity(bootUid, bootCachedState.securitySettings);
  });
  const [securityModalTab, setSecurityModalTab] = useState<
    'pin' | 'report' | null
  >(null);
  const [showWeeklyReportModal, setShowWeeklyReportModal] = useState(false);

  const [activeView, setActiveView] = useState<ActiveView>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('view');
      const valid: ActiveView[] = [
        'dashboard',
        'accounts',
        'loans',
        'subscriptions',
        'transactions',
        'analytics',
        'alerts',
      ];
      if (param && valid.includes(param as ActiveView)) {
        return param as ActiveView;
      }
    } catch {
      // ignore
    }
    return 'dashboard';
  });
  const [loansFilter, setLoansFilter] = useState<
    'all' | 'received' | 'granted' | 'due_soon' | 'on_track' | 'overdue' | 'settled'
  >(() => {
    try {
      const dir = new URLSearchParams(window.location.search).get('direction');
      if (dir === 'granted' || dir === 'received') return dir;
    } catch {
      // ignore
    }
    return 'all';
  });
  const [analyticsTab, setAnalyticsTab] = useState<AnalyticsTab>('stats');
  const [txAccountFilter, setTxAccountFilter] = useState<string>('all');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showMoreModal, setShowMoreModal] = useState(false);
  const [showQuickAddSheet, setShowQuickAddSheet] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [loanModalTarget, setLoanModalTarget] = useState<{
    mode: 'new' | 'edit';
    direction?: LoanDirection;
    loan?: Loan;
  } | null>(null);
  const [txModalTarget, setTxModalTarget] = useState<{
    mode: 'new' | 'edit';
    type?: TransactionType;
    tx?: Transaction;
    prefill?: Transaction;
  } | null>(null);
  const [showDataModal, setShowDataModal] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(
    () => {
      try {
        return localStorage.getItem('kaudal-pwa-banner-dismissed') === '1';
      } catch {
        return false;
      }
    }
  );
  const [accountModalTarget, setAccountModalTarget] = useState<{
    mode: 'new' | 'edit';
    account?: FinancialAccount;
  } | null>(null);
  const [goalModalTarget, setGoalModalTarget] = useState<{
    mode: 'new' | 'edit';
    goal?: SavingsGoal;
  } | null>(null);
  const [receiptModalData, setReceiptModalData] =
    useState<PaymentReceiptData | null>(null);
  const [subscriptionModalTarget, setSubscriptionModalTarget] = useState<{
    mode: 'new' | 'edit';
    subscription?: Subscription;
  } | null>(null);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<{
    loan: Loan;
    installment: LoanInstallment;
  } | null>(null);
  const [postponeTarget, setPostponeTarget] = useState<{
    loan: Loan;
    installment?: LoanInstallment;
  } | null>(null);
  const [showExchangeRatesModal, setShowExchangeRatesModal] = useState(false);
  const [recurringModalTab, setRecurringModalTab] = useState<
    'templates' | 'recurring' | 'categorization' | null
  >(null);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showBankImportModal, setShowBankImportModal] = useState(false);
  const [showCategoriesModal, setShowCategoriesModal] = useState(false);
  const [showBudgetsModal, setShowBudgetsModal] = useState(false);
  const [reconcileAccountTarget, setReconcileAccountTarget] =
    useState<FinancialAccount | null>(null);
  const [toastMessage, setRawToastMessage] = useState<string | null>(null);
  const [pendingUndo, setPendingUndo] = useState<{
    txs: Transaction[];
    accountRestores: { accountId: string; delta: number }[];
  } | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);

  const setToastMessage = (msg: string | null) => {
    setPendingUndo(null);
    setRawToastMessage(msg);
  };

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, String(darkMode));
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    if (!toastMessage) return;
    const duration = pendingUndo ? 7000 : 4500;
    const timer = window.setTimeout(() => {
      setRawToastMessage(null);
      setPendingUndo(null);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [toastMessage, pendingUndo]);

  useEffect(() => {
    let cancelled = false;
    let redirectChecked = false;
    let unsub: (() => void) | null = null;
    let latestAuthUser: User | null | undefined = undefined;

    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled) {
        setAuthReady(true);
      }
    }, 5500);

    const applyAuthUser = (nextUser: User | null) => {
      if (cancelled) return;
      if (nextUser) {
        clearPendingRedirect();
        try {
          localStorage.setItem(LAST_UID_KEY, nextUser.uid);
        } catch {
          // ignore
        }
        setUser(nextUser);
        setAuthError(null);
        setAuthReady(true);
        window.clearTimeout(fallbackTimer);
        return;
      }

      if (!redirectChecked) {
        // Wait until getRedirectResult finishes before concluding user is signed out
        return;
      }

      try {
        localStorage.removeItem(LAST_UID_KEY);
      } catch {
        // ignore
      }
      setUser(null);
      setAuthReady(true);
      window.clearTimeout(fallbackTimer);
      setFirestoreReady(false);
      setIsPinLocked(false);
      workspaceEnsuredRef.current = null;
      processedAutoDebitsRef.current.clear();
      processedRecurringRef.current.clear();
      mondayDeliveredRef.current = null;
      setExchangeRates(undefined);
      setSecuritySettings(DEFAULT_SECURITY_SETTINGS);
      setWeeklyReportSettings(DEFAULT_WEEKLY_REPORT_SETTINGS);
      setAccounts([]);
      setTransactions([]);
      setLoans([]);
      setSubscriptions([]);
      setBudgets([]);
      setGoals([]);
      setQuickTemplates([]);
      setRecurringRules([]);
      setCategorizationRules([]);
      setCustomCategories([]);
    };

    void (async () => {
      await authPersistenceReady;
      if (cancelled) return;

      unsub = onAuthStateChanged(auth, (nextUser) => {
        latestAuthUser = nextUser;
        applyAuthUser(nextUser);
      });

      const hadPendingRedirect = consumePendingRedirect();

      try {
        const redirectResult = await getRedirectResult(auth);
        redirectChecked = true;
        if (cancelled) return;

        if (redirectResult?.user) {
          applyAuthUser(redirectResult.user);
          return;
        }

        if (hadPendingRedirect && !auth.currentUser && !latestAuthUser) {
          setAuthError(
            'Tu navegador bloqueó el retorno de sesión por redirección (cookies de terceros). Toca «Continuar con Google» para entrar usando la ventana directa de Google.'
          );
        }
      } catch (err: unknown) {
        redirectChecked = true;
        if (cancelled) return;
        clearPendingRedirect();
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'auth/unauthorized-domain') {
          const host =
            typeof window !== 'undefined' ? window.location.hostname : '';
          setAuthError(
            `El dominio "${host}" no está autorizado en Firebase Console → Authentication → Settings → Authorized domains.`
          );
        } else if (code && code !== 'auth/no-auth-event') {
          setAuthError(
            err instanceof Error
              ? err.message
              : 'No se pudo completar el acceso con Google.'
          );
        }
      }

      if (latestAuthUser !== undefined) {
        applyAuthUser(latestAuthUser);
      } else if (auth.currentUser) {
        applyAuthUser(auth.currentUser);
      } else {
        applyAuthUser(null);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      if (unsub) unsub();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const cached = readCachedState(user.uid);
    if (cached) {
      setCurrency(cached.currency);
      setExchangeRates(cached.exchangeRates);
      setAlertSettings(cached.alertSettings);
      setDismissedAlertIds(cached.dismissedAlertIds);
      const cachedSec = cached.securitySettings ?? DEFAULT_SECURITY_SETTINGS;
      const cachedRep =
        cached.weeklyReportSettings ?? DEFAULT_WEEKLY_REPORT_SETTINGS;
      setSecuritySettings(cachedSec);
      setWeeklyReportSettings(cachedRep);
      if (shouldLockByInactivity(user.uid, cachedSec)) {
        setPinLockedInStorage(user.uid, true);
        setIsPinLocked(true);
      }
      setAccounts(cached.accounts);
      setTransactions(cached.transactions);
      setLoans(cached.loans);
      setSubscriptions(cached.subscriptions);
      setBudgets(cached.budgets);
      setGoals(cached.goals ?? []);
      setQuickTemplates(cached.quickTemplates ?? []);
      setRecurringRules(cached.recurringRules ?? []);
      setCategorizationRules(cached.categorizationRules ?? []);
      setCustomCategories(cached.customCategories ?? []);
      setFirestoreReady(true);
    } else {
      setFirestoreReady(false);
    }

    const unsub = subscribeUserFinance(user.uid, {
      onWorkspace: (ws, exists) => {
        setCurrency(ws.currency);
        setExchangeRates(ws.exchangeRates);
        setAlertSettings(ws.alertSettings);
        setDismissedAlertIds(ws.dismissedAlertIds);
        setGoals(ws.goals ?? []);
        setQuickTemplates(ws.quickTemplates ?? []);
        setRecurringRules(ws.recurringRules ?? []);
        setCategorizationRules(ws.categorizationRules ?? []);
        setCustomCategories(ws.customCategories ?? []);
        setSecuritySettings(ws.securitySettings);
        setWeeklyReportSettings(ws.weeklyReportSettings);
        if (shouldLockByInactivity(user.uid, ws.securitySettings)) {
          setPinLockedInStorage(user.uid, true);
          setIsPinLocked(true);
        }
        if (!exists && workspaceEnsuredRef.current !== user.uid) {
          workspaceEnsuredRef.current = user.uid;
          void ensureWorkspaceDoc(user.uid, ws);
        } else if (exists) {
          workspaceEnsuredRef.current = user.uid;
        }
      },
      onAccounts: setAccounts,
      onTransactions: setTransactions,
      onLoans: setLoans,
      onSubscriptions: setSubscriptions,
      onBudgets: setBudgets,
      onInitialLoaded: () => {
        setFirestoreReady(true);
      },
    });
    return () => unsub();
  }, [user?.uid]);

  const state: FinanceState = useMemo(
    () => ({
      currency,
      exchangeRates,
      accounts,
      transactions,
      loans,
      subscriptions,
      budgets,
      goals,
      quickTemplates,
      recurringRules,
      categorizationRules,
      customCategories,
      alertSettings,
      dismissedAlertIds,
      securitySettings,
      weeklyReportSettings,
    }),
    [
      currency,
      exchangeRates,
      accounts,
      transactions,
      loans,
      subscriptions,
      budgets,
      goals,
      quickTemplates,
      recurringRules,
      categorizationRules,
      customCategories,
      alertSettings,
      dismissedAlertIds,
      securitySettings,
      weeklyReportSettings,
    ]
  );

  const persistWorkspaceMeta = async (
    uid: string,
    overrides: Partial<
      Pick<
        FinanceState,
        | 'currency'
        | 'exchangeRates'
        | 'alertSettings'
        | 'dismissedAlertIds'
        | 'goals'
        | 'quickTemplates'
        | 'recurringRules'
        | 'categorizationRules'
        | 'customCategories'
        | 'securitySettings'
        | 'weeklyReportSettings'
      >
    > = {}
  ) => {
    await ensureWorkspaceDoc(uid, {
      currency,
      exchangeRates,
      alertSettings,
      dismissedAlertIds,
      goals,
      quickTemplates,
      recurringRules,
      categorizationRules,
      customCategories,
      securitySettings,
      weeklyReportSettings,
      ...overrides,
    });
  };

  useEffect(() => {
    if (!user || !firestoreReady) return;
    writeCachedState(user.uid, state);
  }, [user, firestoreReady, state]);

  const todayISO = getTodayISO();

  // 15-minute inactivity watcher + wake-from-sleep / tab-switch lock check
  useEffect(() => {
    if (!user || !securitySettings.pinEnabled || !securitySettings.pinHash) {
      return;
    }

    if (isPinLocked) return;

    let lastRecorded = 0;
    const lockIfExpired = () => {
      if (shouldLockByInactivity(user.uid, securitySettings)) {
        setPinLockedInStorage(user.uid, true);
        setIsPinLocked(true);
        return true;
      }
      return false;
    };

    const handleActivity = () => {
      if (lockIfExpired()) return;
      const now = Date.now();
      if (now - lastRecorded >= 4000) {
        lastRecorded = now;
        recordUserActivity(user.uid, now);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      if (!lockIfExpired()) {
        recordUserActivity(user.uid);
      }
    };

    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
      'mousemove',
    ];
    for (const evt of events) {
      window.addEventListener(evt, handleActivity, { passive: true });
    }
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const intervalId = window.setInterval(() => {
      lockIfExpired();
    }, 10_000);

    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, handleActivity);
      }
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [user, securitySettings, isPinLocked]);

  // Automatic Monday weekly report trigger (every Monday once unlocked)
  const currentMondayISO = useMemo(
    () => getMondayOfWeekISO(todayISO),
    [todayISO]
  );
  const isTodayMonday = useMemo(() => isMondayISO(todayISO), [todayISO]);

  useEffect(() => {
    if (
      !user ||
      !firestoreReady ||
      isPinLocked ||
      !weeklyReportSettings.enabled ||
      !isTodayMonday
    ) {
      return;
    }
    if (weeklyReportSettings.lastDeliveredWeekKey === currentMondayISO) {
      return;
    }
    if (mondayDeliveredRef.current === currentMondayISO) {
      return;
    }
    mondayDeliveredRef.current = currentMondayISO;

    const report = buildWeeklyReportData(state, todayISO, 'closed-week');
    const nextRep: WeeklyReportSettings = {
      ...weeklyReportSettings,
      lastDeliveredWeekKey: currentMondayISO,
    };
    setWeeklyReportSettings(nextRep);
    void persistWorkspaceMeta(user.uid, { weeklyReportSettings: nextRep });

    if (weeklyReportSettings.browserNotifications) {
      void sendWeeklyBrowserNotification(report, currency);
    }
    if (weeklyReportSettings.autoOpenOnMonday) {
      setShowWeeklyReportModal(true);
    }
    setToastMessage(
      `Reporte semanal del lunes (${report.periodLabel}) listo.`
    );
  }, [
    user,
    firestoreReady,
    isPinLocked,
    weeklyReportSettings,
    isTodayMonday,
    currentMondayISO,
    state,
    todayISO,
    currency,
    exchangeRates,
    alertSettings,
    dismissedAlertIds,
    goals,
    quickTemplates,
    recurringRules,
    securitySettings,
  ]);

  useEffect(() => {
    if (!user || !firestoreReady || subscriptions.length === 0 || accounts.length === 0) {
      return;
    }

    const dueSubs = subscriptions.filter(
      (sub) =>
        sub.status === 'active' &&
        sub.autoDebit &&
        sub.nextBillingDate <= todayISO &&
        sub.lastDebitedDate !== sub.nextBillingDate
    );

    if (dueSubs.length === 0) return;

    const runAutoDebits = async () => {
      let processedCount = 0;
      for (const sub of dueSubs) {
        const key = `${sub.id}:${sub.nextBillingDate}`;
        if (processedAutoDebitsRef.current.has(key)) continue;

        const acc = accounts.find((a) => a.id === sub.accountId);
        if (!acc) continue;

        processedAutoDebitsRef.current.add(key);

        const nextDate = advanceSubscriptionDate(
          sub.nextBillingDate,
          sub.cycle,
          sub.billingDay
        );
        const accCurr = getAccountCurrency(acc, currency);
        const debitAmt = convertCurrency(
          sub.amount,
          currency,
          accCurr,
          exchangeRates
        );

        const autoTx: Transaction = {
          id: `tx-sub-${sub.id}-${sub.nextBillingDate}`,
          date: sub.nextBillingDate,
          description: `Débito automático · ${sub.name}`,
          amount: debitAmt,
          type: 'expense',
          category: sub.category,
          accountId: acc.id,
          currency: accCurr,
          recurring: true,
          subscriptionId: sub.id,
        };

        await Promise.all([
          updateAccountBalanceFirestore(
            user.uid,
            acc.id,
            roundMoney(acc.balance - debitAmt)
          ),
          createTransactionFirestore(user.uid, autoTx),
          updateSubscriptionScheduleFirestore(
            user.uid,
            sub.id,
            nextDate,
            sub.nextBillingDate
          ),
        ]);
        processedCount++;
      }

      if (processedCount > 0) {
        setToastMessage(
          processedCount === 1
            ? 'Se ejecutó 1 débito automático de suscripción.'
            : `Se ejecutaron ${processedCount} débitos automáticos de suscripciones.`
        );
      }
    };

    void runAutoDebits();
  }, [
    user,
    firestoreReady,
    subscriptions,
    accounts,
    todayISO,
    currency,
    exchangeRates,
  ]);

  // Automatic execution of active RecurringRules on due dates
  useEffect(() => {
    if (
      !user ||
      !firestoreReady ||
      isPinLocked ||
      recurringRules.length === 0 ||
      accounts.length === 0
    ) {
      return;
    }

    const dueRules = recurringRules.filter(
      (r) =>
        r.status === 'active' &&
        r.autoRun &&
        r.nextRunDate <= todayISO &&
        r.lastRunDate !== r.nextRunDate
    );
    if (dueRules.length === 0) return;

    const runRules = async () => {
      let appliedCount = 0;
      const balanceDeltaByAcc = new Map<string, number>();
      const updatedRules = [...recurringRules];

      for (const rule of dueRules) {
        const acc = accounts.find((a) => a.id === rule.accountId);
        if (!acc) continue;
        const accCurr = getAccountCurrency(acc, currency);
        const ruleCurr = rule.currency ?? accCurr;

        let cursor = rule.nextRunDate;
        let lastApplied = rule.lastRunDate;
        let guard = 0;

        while (cursor && cursor <= todayISO && guard < 6) {
          const dedupKey = `${rule.id}:${cursor}`;
          if (processedRecurringRef.current.has(dedupKey)) {
            cursor = advanceRecurringRuleDate(cursor, rule.cycle, rule.billingDay);
            guard++;
            continue;
          }
          processedRecurringRef.current.add(dedupKey);

          const amtInAcc = convertCurrency(
            rule.amount,
            ruleCurr,
            accCurr,
            exchangeRates
          );
          const autoTx: Transaction = {
            id: `tx-rec-${rule.id}-${cursor}`,
            date: cursor,
            description: `Recurrente · ${rule.description || rule.name}`,
            amount: amtInAcc,
            type: rule.type,
            category: rule.category,
            accountId: acc.id,
            currency: accCurr,
            recurring: true,
          };
          await createTransactionFirestore(user.uid, autoTx);
          balanceDeltaByAcc.set(
            acc.id,
            (balanceDeltaByAcc.get(acc.id) ?? 0) +
              (rule.type === 'income' ? amtInAcc : -amtInAcc)
          );
          lastApplied = cursor;
          cursor = advanceRecurringRuleDate(cursor, rule.cycle, rule.billingDay);
          appliedCount++;
          guard++;
        }

        const idx = updatedRules.findIndex((r) => r.id === rule.id);
        if (idx >= 0) {
          updatedRules[idx] = {
            ...updatedRules[idx],
            nextRunDate: cursor,
            lastRunDate: lastApplied,
          };
        }
      }

      if (appliedCount > 0) {
        for (const [accId, delta] of balanceDeltaByAcc.entries()) {
          const acc = accounts.find((a) => a.id === accId);
          if (acc && Math.abs(delta) > 0.001) {
            await updateAccountBalanceFirestore(
              user.uid,
              acc.id,
              roundMoney(acc.balance + delta)
            );
          }
        }
        setRecurringRules(updatedRules);
        await persistWorkspaceMeta(user.uid, { recurringRules: updatedRules });
        setToastMessage(
          appliedCount === 1
            ? 'Se registró 1 movimiento recurrente programado.'
            : `Se registraron ${appliedCount} movimientos recurrentes programados.`
        );
      }
    };

    void runRules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    user,
    firestoreReady,
    isPinLocked,
    recurringRules,
    accounts,
    todayISO,
    currency,
    exchangeRates,
  ]);

  // Listen for Service Worker notificationclick deep-link messages
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    const validViews: ActiveView[] = [
      'dashboard',
      'accounts',
      'loans',
      'subscriptions',
      'transactions',
      'analytics',
      'alerts',
    ];
    const handleSwMessage = (event: MessageEvent) => {
      const payload = event.data;
      if (!payload || payload.type !== 'KAUDAL_OPEN_VIEW') return;
      if (validViews.includes(payload.view)) {
        setActiveView(payload.view);
        if (
          payload.view === 'loans' &&
          (payload.direction === 'granted' || payload.direction === 'received')
        ) {
          setLoansFilter(payload.direction);
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  // Automatic daily PWA push notifications for upcoming and overdue loan installments
  useEffect(() => {
    if (
      !user ||
      !firestoreReady ||
      isPinLocked ||
      loans.length === 0 ||
      alertSettings.enableLoanPushNotifications === false ||
      getLoanPushPermissionState() !== 'granted'
    ) {
      return;
    }

    const triggerCheck = () => {
      const freshToday = getTodayISO();
      void deliverLoanDuePushNotifications({
        uid: user.uid,
        loans,
        currency,
        alertSettings,
        todayISO: freshToday,
      });
    };

    triggerCheck();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerCheck();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user, firestoreReady, isPinLocked, loans, currency, alertSettings]);

  // Global Cmd/Ctrl + K keyboard shortcut for instant search
  useEffect(() => {
    if (!user || isPinLocked) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [user, isPinLocked]);

  // Consume PWA manifest shortcut ?action= query parameters once authenticated
  useEffect(() => {
    if (!user || !firestoreReady || isPinLocked) return;
    try {
      const url = new URL(window.location.href);
      const action = url.searchParams.get('action');
      if (!action) return;

      if (action === 'new-expense') {
        setTxModalTarget({ mode: 'new', type: 'expense' });
      } else if (action === 'new-income') {
        setTxModalTarget({ mode: 'new', type: 'income' });
      } else if (action === 'loans') {
        setActiveView('loans');
      } else if (action === 'analytics') {
        setActiveView('analytics');
        setAnalyticsTab('stats');
      }

      url.searchParams.delete('action');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore invalid URL
    }
  }, [user, firestoreReady, isPinLocked]);

  const alerts = useMemo(() => buildAlerts(state, todayISO), [state, todayISO]);
  const criticalCount = useMemo(
    () => alerts.filter((a) => a.severity === 'critical').length,
    [alerts]
  );

  const formatAuthErrorMessage = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/unauthorized-domain') {
      const host =
        typeof window !== 'undefined' ? window.location.hostname : '';
      return `El dominio "${host}" no está autorizado en Firebase. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    if (code === 'auth/popup-blocked') {
      return 'Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para este sitio e intenta de nuevo.';
    }
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return 'Cerraste la ventana de Google antes de completar el acceso.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Sin conexión estable con Google. Verifica tu internet e intenta nuevamente.';
    }
    return err instanceof Error
      ? err.message
      : 'No se pudo iniciar sesión con Google.';
  };

  const handleGoogleRedirectSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await authPersistenceReady;
      markPendingRedirect();
      await signInWithRedirect(auth, googleProvider);
    } catch (err: unknown) {
      clearPendingRedirect();
      setAuthError(formatAuthErrorMessage(err));
      setSigningIn(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    clearPendingRedirect();
    try {
      // Invoke signInWithPopup synchronously inside the click gesture so Safari/mobile browsers do not block the popup
      const credential = await signInWithPopup(auth, googleProvider);
      if (credential?.user) {
        setUser(credential.user);
        setAuthReady(true);
      }
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const isTopLevel =
        typeof window !== 'undefined' && window.self === window.top;

      if (
        isTopLevel &&
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await handleGoogleRedirectSignIn();
        return;
      }

      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    const uid = user?.uid;
    try {
      localStorage.removeItem(LAST_UID_KEY);
      if (uid) {
        localStorage.removeItem(`${CACHE_PREFIX}${uid}`);
        clearPinSessionStorage(uid);
      }
    } catch {
      // ignore
    }
    setIsPinLocked(false);
    await signOut(auth);
  };

  const handleVerifyPin = async (pin: string) => {
    const targetUid = user?.uid ?? bootUid;
    const targetSec = user
      ? securitySettings
      : bootCachedState?.securitySettings;
    if (!targetUid || !targetSec?.pinHash) return false;
    const ok = await verifySecurityPin(pin, targetUid, targetSec.pinHash);
    if (ok) {
      recordUserActivity(targetUid);
      setPinLockedInStorage(targetUid, false);
      setIsPinLocked(false);
    }
    return ok;
  };

  const handleBiometricUnlock = () => {
    const targetUid = user?.uid ?? bootUid;
    if (targetUid) {
      recordUserActivity(targetUid);
      setPinLockedInStorage(targetUid, false);
    }
    setIsPinLocked(false);
  };

  const handleForgotPin = async () => {
    if (!user) return;
    await reauthenticateWithPopup(user, googleProvider);
    const nextSec: SecuritySettings = {
      pinEnabled: false,
      inactivityMinutes: securitySettings.inactivityMinutes || 15,
    };
    setSecuritySettings(nextSec);
    recordUserActivity(user.uid);
    setPinLockedInStorage(user.uid, false);
    setIsPinLocked(false);
    await persistWorkspaceMeta(user.uid, { securitySettings: nextSec });
    setToastMessage('Cuenta verificada con Google. PIN desactivado.');
  };

  const handleLockNow = () => {
    if (!user || !securitySettings.pinEnabled) return;
    setPinLockedInStorage(user.uid, true);
    setIsPinLocked(true);
  };

  const handleSaveSecuritySettings = async (nextSec: SecuritySettings) => {
    if (!user) return;
    setSecuritySettings(nextSec);
    if (nextSec.pinEnabled) {
      recordUserActivity(user.uid);
      setPinLockedInStorage(user.uid, false);
      setIsPinLocked(false);
    } else {
      clearPinSessionStorage(user.uid);
      setIsPinLocked(false);
    }
    await persistWorkspaceMeta(user.uid, { securitySettings: nextSec });
    setToastMessage(
      nextSec.pinEnabled
        ? `PIN activado (bloqueo tras ${nextSec.inactivityMinutes} min).`
        : 'PIN de seguridad desactivado.'
    );
  };

  const handleSaveWeeklyReportSettings = async (
    nextRep: WeeklyReportSettings
  ) => {
    if (!user) return;
    setWeeklyReportSettings(nextRep);
    await persistWorkspaceMeta(user.uid, { weeklyReportSettings: nextRep });
    setToastMessage('Preferencias de reporte semanal guardadas.');
  };

  const handleSaveExchangeRates = async (nextRates: ExchangeRates) => {
    if (!user) return;
    setExchangeRates(nextRates);
    await persistWorkspaceMeta(user.uid, { exchangeRates: nextRates });
    setToastMessage('Tasas de cambio actualizadas.');
  };

  const handleSaveCustomCategories = async (nextCategories: CustomCategory[]) => {
    if (!user) return;
    setCustomCategories(nextCategories);
    await persistWorkspaceMeta(user.uid, { customCategories: nextCategories });
    setToastMessage('Categorías personalizadas guardadas.');
  };

  const handleSaveQuickTemplates = async (nextTemplates: QuickTemplate[]) => {
    if (!user) return;
    setQuickTemplates(nextTemplates);
    await persistWorkspaceMeta(user.uid, { quickTemplates: nextTemplates });
    setToastMessage('Plantillas rápidas actualizadas.');
  };

  const handleRunQuickTemplate = async (tpl: QuickTemplate) => {
    if (!user) return;
    const acc =
      (tpl.accountId ? accounts.find((a) => a.id === tpl.accountId) : undefined) ??
      accounts[0];
    const accCurr = getAccountCurrency(acc, currency);
    const tplCurr = tpl.currency ?? accCurr;
    const txAmount = acc
      ? convertCurrency(tpl.amount, tplCurr, accCurr, exchangeRates)
      : tpl.amount;

    const newTx: Transaction = {
      id: `tx-tpl-${Date.now()}`,
      date: todayISO,
      description: tpl.description || tpl.name,
      amount: txAmount,
      type: tpl.type,
      category: tpl.category,
      accountId: acc?.id,
      currency: acc ? accCurr : tplCurr,
      tags: tpl.tags,
    };

    await createTransactionFirestore(user.uid, newTx);
    if (acc) {
      const nextBal = roundMoney(
        acc.balance + (tpl.type === 'income' ? txAmount : -txAmount)
      );
      await updateAccountBalanceFirestore(user.uid, acc.id, nextBal);
    }
    setToastMessage(
      `Plantilla "${tpl.name}" registrada (${formatCurrency(txAmount, newTx.currency ?? currency)}).`
    );
  };

  const handleSaveRecurringRules = async (nextRules: RecurringRule[]) => {
    if (!user) return;
    setRecurringRules(nextRules);
    await persistWorkspaceMeta(user.uid, { recurringRules: nextRules });
    setToastMessage('Reglas recurrentes guardadas.');
  };

  const handleSaveCategorizationRules = async (
    nextRules: CategorizationRule[]
  ) => {
    if (!user) return;
    setCategorizationRules(nextRules);
    await persistWorkspaceMeta(user.uid, { categorizationRules: nextRules });
    setToastMessage('Reglas de auto-categorización guardadas.');
  };

  const handleRunRecurringRuleNow = async (rule: RecurringRule) => {
    if (!user) return;
    const acc = accounts.find((a) => a.id === rule.accountId);
    const accCurr = getAccountCurrency(acc, currency);
    const ruleCurr = rule.currency ?? accCurr;
    const txAmount = acc
      ? convertCurrency(rule.amount, ruleCurr, accCurr, exchangeRates)
      : rule.amount;

    const newTx: Transaction = {
      id: `tx-rec-manual-${rule.id}-${Date.now()}`,
      date: todayISO,
      description: `Recurrente · ${rule.description || rule.name}`,
      amount: txAmount,
      type: rule.type,
      category: rule.category,
      accountId: acc?.id,
      currency: acc ? accCurr : ruleCurr,
      recurring: true,
    };

    await createTransactionFirestore(user.uid, newTx);
    if (acc) {
      const nextBal = roundMoney(
        acc.balance + (rule.type === 'income' ? txAmount : -txAmount)
      );
      await updateAccountBalanceFirestore(user.uid, acc.id, nextBal);
    }

    const baseAdvance =
      rule.nextRunDate > todayISO ? rule.nextRunDate : todayISO;
    const nextDate = advanceRecurringRuleDate(
      baseAdvance,
      rule.cycle,
      rule.billingDay
    );
    const nextRules = recurringRules.map((r) =>
      r.id === rule.id
        ? { ...r, nextRunDate: nextDate, lastRunDate: todayISO }
        : r
    );
    setRecurringRules(nextRules);
    await persistWorkspaceMeta(user.uid, { recurringRules: nextRules });
    setToastMessage(
      `"${rule.name}" aplicado. Próximo: ${formatDateShort(nextDate)}.`
    );
  };

  const handleTestWeeklyNotification = async () => {
    const report = buildWeeklyReportData(state, todayISO, 'closed-week');
    return sendWeeklyBrowserNotification(report, currency);
  };

  const handleLoadDemoData = async () => {
    if (!user) return;
    setSeedingDemo(true);
    try {
      await seedUserWorkspaceFirestore(user.uid, createSeedState());
      setToastMessage('Datos de ejemplo sincronizados en Firebase.');
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleClearAll = async () => {
    if (!user) return;
    await clearUserCollectionsFirestore(user.uid);
    const cashAcc: FinancialAccount = {
      id: `acc-cash-${Date.now()}`,
      name: 'Efectivo en Caja',
      type: 'cash',
      balance: 0,
      initialBalance: 0,
      accentColor: '#D97706',
      active: true,
      currency,
    };
    await saveAccountToFirestore(user.uid, cashAcc, true);
    setGoals([]);
    setQuickTemplates([]);
    setRecurringRules([]);
    setCategorizationRules([]);
    setCustomCategories([]);
    await persistWorkspaceMeta(user.uid, {
      dismissedAlertIds: [],
      goals: [],
      quickTemplates: [],
      recurringRules: [],
      categorizationRules: [],
      customCategories: [],
    });
    setToastMessage('Espacio de trabajo reiniciado.');
  };

  const handleImportState = async (next: FinanceState) => {
    if (!user) return;
    await seedUserWorkspaceFirestore(user.uid, next);
    setToastMessage('Respaldo importado en Firebase.');
  };

  const handleSaveLoan = async (
    savedLoan: Loan,
    isEdit: boolean,
    accountImpact?: NewLoanAccountImpact
  ) => {
    if (!user) return;
    await saveLoanFirestore(user.uid, savedLoan, !isEdit);

    let accountSummary = '';
    if (!isEdit && accountImpact?.recordInLedger && accountImpact.accountId) {
      const acc = accounts.find((a) => a.id === accountImpact.accountId);
      if (acc) {
        const loanCurr = getLoanCurrency(savedLoan, currency);
        const accCurr = getAccountCurrency(acc, currency);
        const amtInAcc = convertCurrency(
          savedLoan.principalAmount,
          loanCurr,
          accCurr,
          exchangeRates
        );
        const isGranted = savedLoan.direction === 'granted';
        const conversionSuffix =
          loanCurr !== accCurr
            ? ` (${formatCurrency(savedLoan.principalAmount, loanCurr)})`
            : '';
        const txDescription = (
          isGranted
            ? `Préstamo otorgado · ${savedLoan.title}${conversionSuffix}`
            : `Préstamo recibido · ${savedLoan.title}${conversionSuffix}`
        ).slice(0, 140);

        const ledgerTx: Transaction = {
          id: `tx-loan-init-${savedLoan.id}`,
          date: accountImpact.movementDate || savedLoan.startDate || todayISO,
          description: txDescription,
          amount: amtInAcc,
          type: isGranted ? 'expense' : 'income',
          category: isGranted ? 'Préstamos Otorgados' : 'Préstamos Recibidos',
          accountId: acc.id,
          currency: accCurr,
          recurring: false,
          loanId: savedLoan.id,
          ...(savedLoan.notes ? { notes: savedLoan.notes.slice(0, 250) } : {}),
          ...(savedLoan.tags && savedLoan.tags.length > 0
            ? { tags: savedLoan.tags }
            : {}),
          ...(savedLoan.receiptDataUrl
            ? { receiptDataUrl: savedLoan.receiptDataUrl }
            : {}),
        };

        const nextBalance = roundMoney(
          acc.balance + (isGranted ? -amtInAcc : amtInAcc)
        );

        await Promise.all([
          createTransactionFirestore(user.uid, ledgerTx),
          updateAccountBalanceFirestore(user.uid, acc.id, nextBalance),
        ]);

        accountSummary = ` · ${
          isGranted ? 'Debitado' : 'Acreditado'
        } ${formatCurrency(amtInAcc, accCurr)} en "${acc.name}"`;
      }
    }

    setLoanModalTarget(null);
    setActiveView('loans');
    setLoansFilter(savedLoan.direction);
    setToastMessage(
      isEdit
        ? `Cambios guardados en "${savedLoan.title}".`
        : `Préstamo "${savedLoan.title}" guardado en Firebase${accountSummary}.`
    );
  };

  const handlePostponeLoan = async (params: {
    loanId: string;
    installmentId?: string;
    targetDueDate: string;
    mode: 'single' | 'all_unpaid';
    reason?: string;
  }) => {
    if (!user) return;
    const targetLoan = loans.find((l) => l.id === params.loanId);
    if (!targetLoan) return;

    const { updatedLoan, shiftedCount } = postponeLoanSchedule({
      loan: targetLoan,
      installmentId: params.installmentId,
      targetDueDate: params.targetDueDate,
      mode: params.mode,
      reason: params.reason,
    });
    await saveLoanFirestore(user.uid, updatedLoan, false);
    setPostponeTarget(null);
    setToastMessage(
      shiftedCount > 1
        ? `${shiftedCount} cuotas reprogramadas desde el ${formatDateShort(params.targetDueDate)} en "${targetLoan.title}".`
        : `Fecha reprogramada para el ${formatDateShort(params.targetDueDate)} en "${targetLoan.title}".`
    );
  };

  const handleConfirmLoanPayment = async (params: {
    loanId: string;
    installmentId: string;
    amount: number;
    paymentDate: string;
    applyExtraToPrincipal: boolean;
    recordInLedger: boolean;
    accountId?: string;
    note?: string;
    receiptDataUrl?: string;
  }) => {
    if (!user) return;
    const targetLoan = loans.find((l) => l.id === params.loanId);
    if (!targetLoan) return;
    const loanCurr = getLoanCurrency(targetLoan, currency);

    const oldTotalInterest = roundMoney(
      targetLoan.installments.reduce((s, i) => s + i.interest, 0)
    );
    const oldTotalAgreed = roundMoney(
      targetLoan.principalAmount + oldTotalInterest
    );
    const oldTotalPaid = roundMoney(
      targetLoan.installments.reduce((s, i) => s + i.paidAmount, 0)
    );
    const previousBalance = Math.max(0, roundMoney(oldTotalAgreed - oldTotalPaid));

    const { updatedLoan, interestSaved } = applyLoanPayment({
      loan: targetLoan,
      installmentId: params.installmentId,
      amount: params.amount,
      paymentDate: params.paymentDate,
      applyExtraToPrincipal: params.applyExtraToPrincipal,
      accountId: params.accountId,
      note: params.note,
      receiptDataUrl: params.receiptDataUrl,
    });

    const isGranted = targetLoan.direction === 'granted';

    await saveLoanFirestore(user.uid, updatedLoan, false);

    if (params.recordInLedger) {
      const descNote = params.note?.trim() ? ` · ${params.note.trim()}` : '';
      const acc = params.accountId
        ? accounts.find((a) => a.id === params.accountId)
        : undefined;
      const accCurr = getAccountCurrency(acc, currency);
      const ledgerCurrency = acc ? accCurr : loanCurr;
      const ledgerAmount = acc
        ? convertCurrency(params.amount, loanCurr, accCurr, exchangeRates)
        : params.amount;

      const newTx: Transaction = {
        id: `tx-loan-${Date.now()}`,
        date: params.paymentDate,
        description: `${isGranted ? 'Cobro' : 'Pago'} ${targetLoan.title}${descNote}`.slice(
          0,
          140
        ),
        amount: ledgerAmount,
        type: isGranted ? 'income' : 'expense',
        category: isGranted ? 'Cobro de Préstamos' : 'Pago de Préstamos',
        accountId: params.accountId,
        currency: ledgerCurrency,
        loanId: targetLoan.id,
        ...(params.receiptDataUrl ? { receiptDataUrl: params.receiptDataUrl } : {}),
      };
      await createTransactionFirestore(user.uid, newTx);

      if (acc) {
        const nextBalance = roundMoney(
          acc.balance + (isGranted ? ledgerAmount : -ledgerAmount)
        );
        await updateAccountBalanceFirestore(user.uid, acc.id, nextBalance);
      }
    }

    const newTotalInterest = roundMoney(
      updatedLoan.installments.reduce((s, i) => s + i.interest, 0)
    );
    const newTotalAgreed = roundMoney(
      updatedLoan.principalAmount + newTotalInterest
    );
    const newTotalPaid = roundMoney(
      updatedLoan.installments.reduce((s, i) => s + i.paidAmount, 0)
    );
    const remainingBalance = Math.max(
      0,
      roundMoney(newTotalAgreed - newTotalPaid)
    );
    const isSettled = updatedLoan.installments.every(
      (i) => i.status === 'paid'
    );
    const accountName = params.accountId
      ? accounts.find((a) => a.id === params.accountId)?.name
      : undefined;

    setPaymentTarget(null);
    setReceiptModalData({
      id: `REC-${Date.now().toString().slice(-6)}`,
      loanId: targetLoan.id,
      loanTitle: targetLoan.title,
      counterparty: targetLoan.counterparty,
      direction: targetLoan.direction,
      paymentDate: params.paymentDate,
      amountPaid: params.amount,
      previousBalance,
      remainingBalance,
      totalPaidToDate: newTotalPaid,
      totalLoanAmount: newTotalAgreed,
      currency: loanCurr,
      accountName,
      note: params.note,
      receiptDataUrl: params.receiptDataUrl,
      isSettled,
    });

    if (interestSaved > 0) {
      setToastMessage(
        `Pago registrado. Ahorraste ${formatCurrency(
          interestSaved,
          loanCurr
        )} en intereses futuros.`
      );
    } else {
      setToastMessage('Movimiento de préstamo guardado. Comprobante listo.');
    }
  };

  const handleDeleteLoan = async (loanId: string) => {
    if (!user) return;
    await deleteLoanFirestore(user.uid, loanId);
    setToastMessage('Préstamo eliminado de la cartera.');
  };

  const handleSaveTransaction = async (
    tx: Transaction,
    previousTx?: Transaction
  ) => {
    if (!user) return;

    if (previousTx) {
      await updateTransactionFirestore(user.uid, tx);

      const deltas = new Map<string, number>();
      if (previousTx.accountId) {
        const prevAcc = accounts.find((a) => a.id === previousTx.accountId);
        const prevAccCurr = getAccountCurrency(prevAcc, currency);
        const prevTxCurr = getTransactionCurrency(previousTx, accounts, currency);
        const prevInAcc = convertCurrency(
          previousTx.amount,
          prevTxCurr,
          prevAccCurr,
          exchangeRates
        );
        const revert =
          previousTx.type === 'income' ? -prevInAcc : prevInAcc;
        deltas.set(
          previousTx.accountId,
          (deltas.get(previousTx.accountId) ?? 0) + revert
        );
      }
      if (tx.accountId) {
        const nextAcc = accounts.find((a) => a.id === tx.accountId);
        const nextAccCurr = getAccountCurrency(nextAcc, currency);
        const txCurr = getTransactionCurrency(tx, accounts, currency);
        const nextInAcc = convertCurrency(
          tx.amount,
          txCurr,
          nextAccCurr,
          exchangeRates
        );
        const apply = tx.type === 'income' ? nextInAcc : -nextInAcc;
        deltas.set(tx.accountId, (deltas.get(tx.accountId) ?? 0) + apply);
      }

      for (const [accId, netDelta] of deltas.entries()) {
        if (Math.abs(netDelta) < 0.001) continue;
        const acc = accounts.find((a) => a.id === accId);
        if (acc) {
          await updateAccountBalanceFirestore(
            user.uid,
            acc.id,
            roundMoney(acc.balance + netDelta)
          );
        }
      }

      setTxModalTarget(null);
      setToastMessage('Movimiento actualizado y saldo ajustado.');
      return;
    }

    await createTransactionFirestore(user.uid, tx);
    if (tx.accountId) {
      const acc = accounts.find((a) => a.id === tx.accountId);
      if (acc) {
        const accCurr = getAccountCurrency(acc, currency);
        const txCurr = getTransactionCurrency(tx, accounts, currency);
        const amtInAcc = convertCurrency(
          tx.amount,
          txCurr,
          accCurr,
          exchangeRates
        );
        const nextBalance = roundMoney(
          acc.balance + (tx.type === 'income' ? amtInAcc : -amtInAcc)
        );
        await updateAccountBalanceFirestore(user.uid, acc.id, nextBalance);
      }
    }
    setTxModalTarget(null);
    setToastMessage('Movimiento guardado y saldo actualizado.');
  };

  const handleBulkImportTransactions = async (
    accountId: string,
    importedTxs: Transaction[]
  ) => {
    if (!user || importedTxs.length === 0) return;
    await Promise.all(
      importedTxs.map((tx) => createTransactionFirestore(user.uid, tx))
    );
    const acc = accounts.find((a) => a.id === accountId);
    if (acc) {
      const accCurr = getAccountCurrency(acc, currency);
      const netDelta = importedTxs.reduce((sum, tx) => {
        const txCurr = tx.currency ?? accCurr;
        const amtInAcc =
          txCurr === accCurr
            ? tx.amount
            : convertCurrency(tx.amount, txCurr, accCurr, exchangeRates);
        return sum + (tx.type === 'income' ? amtInAcc : -amtInAcc);
      }, 0);
      await updateAccountBalanceFirestore(
        user.uid,
        acc.id,
        roundMoney(acc.balance + netDelta)
      );
    }
    setShowBankImportModal(false);
    setToastMessage(
      `${importedTxs.length} movimiento${importedTxs.length === 1 ? '' : 's'} importado${importedTxs.length === 1 ? '' : 's'} y saldo actualizado.`
    );
  };

  const handleSaveGoal = async (goal: SavingsGoal) => {
    if (!user) return;
    const exists = goals.some((g) => g.id === goal.id);
    const nextGoals = exists
      ? goals.map((g) => (g.id === goal.id ? goal : g))
      : [...goals, goal].slice(0, 20);
    setGoals(nextGoals);
    await persistWorkspaceMeta(user.uid, { goals: nextGoals });
    setGoalModalTarget(null);
    setToastMessage(`Meta "${goal.name}" guardada.`);
  };

  const handleDeleteGoal = async (goalId: string) => {
    if (!user) return;
    const nextGoals = goals.filter((g) => g.id !== goalId);
    setGoals(nextGoals);
    await persistWorkspaceMeta(user.uid, { goals: nextGoals });
    setGoalModalTarget(null);
    setToastMessage('Meta de ahorro eliminada.');
  };

  const handleDepositGoal = async (
    goal: SavingsGoal,
    amount: number,
    deductFromAccount: boolean
  ) => {
    if (!user || amount <= 0) return;
    const nextGoals = goals.map((g) =>
      g.id === goal.id
        ? { ...g, currentAmount: roundMoney(g.currentAmount + amount) }
        : g
    );
    setGoals(nextGoals);
    await persistWorkspaceMeta(user.uid, { goals: nextGoals });
    if (deductFromAccount && goal.accountId) {
      const acc = accounts.find((a) => a.id === goal.accountId);
      if (acc) {
        const accCurr = getAccountCurrency(acc, currency);
        const amtInAcc = convertCurrency(amount, currency, accCurr, exchangeRates);
        await updateAccountBalanceFirestore(
          user.uid,
          acc.id,
          roundMoney(acc.balance - amtInAcc)
        );
      }
    }
    setToastMessage(
      `+${formatCurrency(amount, currency)} apartado en "${goal.name}".`
    );
  };

  const handleDeleteTransaction = async (txId: string) => {
    if (!user) return;
    const target = transactions.find((t) => t.id === txId);
    if (!target) return;

    if (target.isTransfer && target.transferGroupId) {
      const legs = transactions.filter(
        (t) => t.transferGroupId === target.transferGroupId
      );
      const accountRestores: { accountId: string; delta: number }[] = [];
      for (const leg of legs) {
        if (leg.accountId) {
          const acc = accounts.find((a) => a.id === leg.accountId);
          if (acc) {
            const accCurr = getAccountCurrency(acc, currency);
            const txCurr = getTransactionCurrency(leg, accounts, currency);
            const amtInAcc = convertCurrency(
              leg.amount,
              txCurr,
              accCurr,
              exchangeRates
            );
            const revert = leg.type === 'income' ? -amtInAcc : amtInAcc;
            await updateAccountBalanceFirestore(
              user.uid,
              acc.id,
              roundMoney(acc.balance + revert)
            );
            accountRestores.push({ accountId: acc.id, delta: -revert });
          }
        }
        await deleteTransactionFirestore(user.uid, leg.id);
      }
      setPendingUndo({ txs: legs, accountRestores });
      setRawToastMessage('Transferencia eliminada y saldos restaurados.');
      return;
    }

    const accountRestores: { accountId: string; delta: number }[] = [];
    if (target.accountId) {
      const acc = accounts.find((a) => a.id === target.accountId);
      if (acc) {
        const accCurr = getAccountCurrency(acc, currency);
        const txCurr = getTransactionCurrency(target, accounts, currency);
        const amtInAcc = convertCurrency(
          target.amount,
          txCurr,
          accCurr,
          exchangeRates
        );
        const revert = target.type === 'income' ? -amtInAcc : amtInAcc;
        await updateAccountBalanceFirestore(
          user.uid,
          acc.id,
          roundMoney(acc.balance + revert)
        );
        accountRestores.push({ accountId: acc.id, delta: -revert });
      }
    }

    await deleteTransactionFirestore(user.uid, txId);
    setPendingUndo({ txs: [target], accountRestores });
    setRawToastMessage(
      target.accountId
        ? 'Movimiento eliminado y saldo revertido.'
        : 'Movimiento eliminado.'
    );
  };

  const handleBulkUpdateTransactionsCategory = async (
    txIds: string[],
    nextCategory: TransactionCategory
  ) => {
    if (!user || txIds.length === 0) return;
    const idSet = new Set(txIds);
    const targets = transactions.filter(
      (tx) => idSet.has(tx.id) && !tx.isTransfer
    );
    if (targets.length === 0) {
      setToastMessage('Las transferencias no cambian de categoría.');
      return;
    }
    await Promise.all(
      targets.map((tx) =>
        updateTransactionFirestore(user.uid, { ...tx, category: nextCategory })
      )
    );
    setToastMessage(
      `${targets.length} movimiento${targets.length === 1 ? '' : 's'} actualizado${targets.length === 1 ? '' : 's'} a "${nextCategory}".`
    );
  };

  const handleBulkAddTagToTransactions = async (
    txIds: string[],
    rawTag: string
  ) => {
    const cleanTag = rawTag.trim().replace(/^#/, '').slice(0, 32);
    if (!user || txIds.length === 0 || !cleanTag) return;
    const idSet = new Set(txIds);
    const targets = transactions.filter((tx) => idSet.has(tx.id));
    await Promise.all(
      targets.map((tx) => {
        const existing = tx.tags ?? [];
        if (existing.includes(cleanTag) || existing.length >= 10) {
          return Promise.resolve();
        }
        return updateTransactionFirestore(user.uid, {
          ...tx,
          tags: [...existing, cleanTag],
        });
      })
    );
    setToastMessage(
      `Etiqueta #${cleanTag} agregada a ${targets.length} movimiento${targets.length === 1 ? '' : 's'}.`
    );
  };

  const handleBulkDeleteTransactions = async (txIds: string[]) => {
    if (!user || txIds.length === 0) return;
    const idSet = new Set(txIds);
    const groupIds = new Set<string>();
    for (const tx of transactions) {
      if (idSet.has(tx.id) && tx.isTransfer && tx.transferGroupId) {
        groupIds.add(tx.transferGroupId);
      }
    }
    const toDelete = transactions.filter(
      (tx) =>
        idSet.has(tx.id) ||
        (tx.isTransfer && tx.transferGroupId && groupIds.has(tx.transferGroupId))
    );

    const deltas = new Map<string, number>();
    for (const tx of toDelete) {
      if (!tx.accountId) continue;
      const acc = accounts.find((a) => a.id === tx.accountId);
      if (!acc) continue;
      const accCurr = getAccountCurrency(acc, currency);
      const txCurr = getTransactionCurrency(tx, accounts, currency);
      const amtInAcc = convertCurrency(tx.amount, txCurr, accCurr, exchangeRates);
      const revert = tx.type === 'income' ? -amtInAcc : amtInAcc;
      deltas.set(acc.id, (deltas.get(acc.id) ?? 0) + revert);
    }

    await Promise.all(
      toDelete.map((tx) => deleteTransactionFirestore(user.uid, tx.id))
    );

    const accountRestores: { accountId: string; delta: number }[] = [];
    for (const [accId, delta] of deltas.entries()) {
      if (Math.abs(delta) < 0.001) continue;
      const acc = accounts.find((a) => a.id === accId);
      if (acc) {
        await updateAccountBalanceFirestore(
          user.uid,
          acc.id,
          roundMoney(acc.balance + delta)
        );
        accountRestores.push({ accountId: acc.id, delta: -delta });
      }
    }

    setPendingUndo({ txs: toDelete, accountRestores });
    setRawToastMessage(
      `${toDelete.length} movimiento${toDelete.length === 1 ? '' : 's'} eliminado${toDelete.length === 1 ? '' : 's'}.`
    );
  };

  const handleUndoDelete = async () => {
    if (!user || !pendingUndo || undoBusy) return;
    const snapshot = pendingUndo;
    setUndoBusy(true);
    setPendingUndo(null);
    try {
      await Promise.all(
        snapshot.txs.map((tx) => createTransactionFirestore(user.uid, tx))
      );
      const aggregated = new Map<string, number>();
      for (const item of snapshot.accountRestores) {
        aggregated.set(
          item.accountId,
          (aggregated.get(item.accountId) ?? 0) + item.delta
        );
      }
      for (const [accId, delta] of aggregated.entries()) {
        if (Math.abs(delta) < 0.001) continue;
        const acc = accounts.find((a) => a.id === accId);
        if (acc) {
          await updateAccountBalanceFirestore(
            user.uid,
            acc.id,
            roundMoney(acc.balance + delta)
          );
        }
      }
      setToastMessage(
        snapshot.txs.length > 1
          ? `${snapshot.txs.length} movimientos restaurados.`
          : 'Movimiento restaurado.'
      );
    } finally {
      setUndoBusy(false);
    }
  };

  const handleSaveAccount = async (account: FinancialAccount) => {
    if (!user) return;
    const exists = accounts.some((a) => a.id === account.id);
    await saveAccountToFirestore(user.uid, account, !exists);
    setAccountModalTarget(null);
    setToastMessage(`Cuenta "${account.name}" guardada.`);
  };

  const handleReconcileAccount = async (payload: {
    account: FinancialAccount;
    realBalance: number;
    createAdjustmentTx: boolean;
    note?: string;
  }) => {
    if (!user) return;
    const { account, realBalance, createAdjustmentTx, note } = payload;
    const accCurr = getAccountCurrency(account, currency);
    const diff = roundMoney(realBalance - account.balance);

    await updateAccountBalanceFirestore(user.uid, account.id, realBalance);

    if (createAdjustmentTx && Math.abs(diff) >= 0.01) {
      const isSurplus = diff > 0;
      const tx: Transaction = {
        id: `tx-arqueo-${Date.now()}`,
        date: todayISO,
        description: note
          ? `Arqueo · ${account.name} (${note})`.slice(0, 140)
          : `Arqueo de saldo · ${account.name}`.slice(0, 140),
        amount: Math.abs(diff),
        type: isSurplus ? 'income' : 'expense',
        category: isSurplus ? 'Otros Ingresos' : 'Otros Gastos',
        accountId: account.id,
        currency: accCurr,
        ...(note ? { notes: note } : {}),
      };
      await createTransactionFirestore(user.uid, tx);
    }

    setReconcileAccountTarget(null);
    setToastMessage(
      Math.abs(diff) >= 0.01
        ? `Arqueo aplicado en "${account.name}" (${diff > 0 ? '+' : ''}${formatCurrency(diff, accCurr)}).`
        : `Cuenta "${account.name}" verificada sin diferencias.`
    );
  };

  const handleDeleteAccount = async (accountId: string) => {
    if (!user) return;
    await deleteAccountFirestore(user.uid, accountId);
    setAccountModalTarget(null);
    setToastMessage('Cuenta eliminada.');
  };

  const handleTransferAccounts = async (payload: TransferPayload) => {
    if (!user) return;
    const fromAcc = accounts.find((a) => a.id === payload.fromId);
    const toAcc = accounts.find((a) => a.id === payload.toId);
    if (!fromAcc || !toAcc) return;

    const fromCurr = getAccountCurrency(fromAcc, currency);
    const toCurr = getAccountCurrency(toAcc, currency);
    const groupId = `trf-${Date.now()}`;
    const noteSuffix = payload.note ? ` · ${payload.note}` : '';

    const outTx: Transaction = {
      id: `tx-${groupId}-out`,
      date: payload.date,
      description: `Transferencia a ${toAcc.name}${noteSuffix}`.slice(0, 140),
      amount: payload.amount,
      type: 'expense',
      category: 'Transferencia entre cuentas',
      accountId: fromAcc.id,
      currency: fromCurr,
      isTransfer: true,
      transferGroupId: groupId,
      transferAccountId: toAcc.id,
      notes: payload.note,
    };

    const inTx: Transaction = {
      id: `tx-${groupId}-in`,
      date: payload.date,
      description: `Transferencia desde ${fromAcc.name}${noteSuffix}`.slice(
        0,
        140
      ),
      amount: payload.convertedAmount,
      type: 'income',
      category: 'Transferencia entre cuentas',
      accountId: toAcc.id,
      currency: toCurr,
      isTransfer: true,
      transferGroupId: groupId,
      transferAccountId: fromAcc.id,
      notes: payload.note,
    };

    await Promise.all([
      updateAccountBalanceFirestore(
        user.uid,
        fromAcc.id,
        roundMoney(fromAcc.balance - payload.amount)
      ),
      updateAccountBalanceFirestore(
        user.uid,
        toAcc.id,
        roundMoney(toAcc.balance + payload.convertedAmount)
      ),
      createTransactionFirestore(user.uid, outTx),
      createTransactionFirestore(user.uid, inTx),
    ]);
    setShowTransferModal(false);
    setToastMessage('Transferencia registrada en el historial de ambas cuentas.');
  };

  const handleSaveSubscription = async (sub: Subscription) => {
    if (!user) return;
    const exists = subscriptions.some((s) => s.id === sub.id);
    await saveSubscriptionFirestore(user.uid, sub, !exists);
    setSubscriptionModalTarget(null);
    setToastMessage(`Suscripción "${sub.name}" guardada.`);
  };

  const handleDebitSubscriptionNow = async (sub: Subscription) => {
    if (!user) return;
    const acc = accounts.find((a) => a.id === sub.accountId);
    if (!acc) {
      setToastMessage('Selecciona una cuenta válida antes de debitar.');
      return;
    }

    const nextDate = advanceSubscriptionDate(
      sub.nextBillingDate > todayISO ? sub.nextBillingDate : todayISO,
      sub.cycle,
      sub.billingDay
    );
    const accCurr = getAccountCurrency(acc, currency);
    const debitAmt = convertCurrency(
      sub.amount,
      currency,
      accCurr,
      exchangeRates
    );

    const tx: Transaction = {
      id: `tx-sub-${sub.id}-${Date.now()}`,
      date: todayISO,
      description: `Suscripción · ${sub.name}`,
      amount: debitAmt,
      type: 'expense',
      category: sub.category,
      accountId: acc.id,
      currency: accCurr,
      recurring: true,
      subscriptionId: sub.id,
    };

    await Promise.all([
      updateAccountBalanceFirestore(
        user.uid,
        acc.id,
        roundMoney(acc.balance - debitAmt)
      ),
      createTransactionFirestore(user.uid, tx),
      updateSubscriptionScheduleFirestore(user.uid, sub.id, nextDate, todayISO),
    ]);

    setToastMessage(
      `${formatCurrency(debitAmt, accCurr)} debitado de "${acc.name}" (${sub.name}).`
    );
  };

  const handleChangeSubscriptionAccount = async (
    sub: Subscription,
    nextAccountId: string
  ) => {
    if (!user) return;
    await updateSubscriptionFlagsFirestore(user.uid, sub.id, {
      status: sub.status,
      autoDebit: sub.autoDebit,
      accountId: nextAccountId,
    });
    const nextAcc = accounts.find((a) => a.id === nextAccountId);
    setToastMessage(
      nextAcc
        ? `"${sub.name}" ahora se debitará de "${nextAcc.name}".`
        : 'Cuenta de débito actualizada.'
    );
  };

  const handleToggleSubscriptionAutoDebit = async (sub: Subscription) => {
    if (!user) return;
    await updateSubscriptionFlagsFirestore(user.uid, sub.id, {
      status: sub.status,
      autoDebit: !sub.autoDebit,
      accountId: sub.accountId,
    });
    setToastMessage(
      !sub.autoDebit
        ? `Auto-débito activado para "${sub.name}".`
        : `Auto-débito cambiado a manual en "${sub.name}".`
    );
  };

  const handleChangeSubscriptionStatus = async (
    sub: Subscription,
    nextStatus: SubscriptionStatus
  ) => {
    if (!user) return;
    await updateSubscriptionFlagsFirestore(user.uid, sub.id, {
      status: nextStatus,
      autoDebit: sub.autoDebit,
      accountId: sub.accountId,
    });
    setToastMessage(
      nextStatus === 'active'
        ? `Suscripción "${sub.name}" reactivada.`
        : `Suscripción "${sub.name}" pausada.`
    );
  };

  const handleDeleteSubscription = async (subId: string) => {
    if (!user) return;
    await deleteSubscriptionFirestore(user.uid, subId);
    setToastMessage('Suscripción eliminada.');
  };

  const handleUpdateAlertSettings = async (next: AlertSettings) => {
    setAlertSettings(next);
    if (!user) return;
    await persistWorkspaceMeta(user.uid, { alertSettings: next });
  };

  const handleDismissAlert = async (id: string) => {
    const nextIds = [...dismissedAlertIds, id];
    setDismissedAlertIds(nextIds);
    if (!user) return;
    await persistWorkspaceMeta(user.uid, { dismissedAlertIds: nextIds });
  };

  const handleRestoreDismissedAlerts = async () => {
    setDismissedAlertIds([]);
    if (!user) return;
    await persistWorkspaceMeta(user.uid, { dismissedAlertIds: [] });
  };

  const handleChangeCurrency = async (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
    if (!user) return;
    await persistWorkspaceMeta(user.uid, { currency: nextCurrency });
  };

  const handleSaveBudget = async (
    category: TransactionCategory,
    monthlyLimit: number
  ) => {
    if (!user) return;
    await saveBudgetFirestore(user.uid, category, monthlyLimit);
    setToastMessage(`Presupuesto de "${category}" guardado.`);
  };

  const handleDeleteBudget = async (category: TransactionCategory) => {
    if (!user) return;
    await deleteBudgetFirestore(user.uid, category);
    setToastMessage(`Presupuesto de "${category}" eliminado.`);
  };

  const handleSelectView = (view: ActiveView, subOption?: string) => {
    setActiveView(view);
    if (view === 'loans') {
      if (subOption === 'granted' || subOption === 'received') {
        setLoansFilter(subOption);
      } else {
        setLoansFilter('all');
      }
    }
    if (view === 'transactions') {
      setTxAccountFilter(subOption ?? 'all');
    }
    if (
      view === 'analytics' &&
      (subOption === 'stats' || subOption === 'statements')
    ) {
      setAnalyticsTab(subOption);
    }
  };

  if (!authReady && bootCachedState) {
    if (isPinLocked && bootCachedState.securitySettings?.pinEnabled) {
      return (
        <PinLockScreen
          userId={bootUid}
          userEmail={null}
          userName="Kaudal"
          inactivityMinutes={
            bootCachedState.securitySettings.inactivityMinutes || 15
          }
          onVerifyPin={handleVerifyPin}
          onBiometricUnlock={handleBiometricUnlock}
          onForgotPin={handleForgotPin}
        />
      );
    }
    const bootAlerts = buildAlerts(bootCachedState, todayISO);
    const bootCritical = bootAlerts.filter((a) => a.severity === 'critical').length;
    return (
      <div className="flex min-h-screen bg-[#F4F6FB] text-slate-900 dark:bg-[#070B14] dark:text-slate-100">
        <Sidebar
          activeView={activeView}
          onSelectView={(v) => handleSelectView(v)}
          alertCount={bootAlerts.length}
          criticalCount={bootCritical}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          onOpenDataModal={() => {}}
          userEmail={null}
          userName="Kaudal"
          onSignOut={() => {}}
          mobileOpen={false}
          onCloseMobile={() => {}}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar
            activeView={activeView}
            currency={bootCachedState.currency}
            alertCount={bootAlerts.length}
            darkMode={darkMode}
            onToggleDark={() => setDarkMode((d) => !d)}
            onChangeCurrency={() => {}}
            onOpenNewTransaction={() => {}}
            onOpenNewLoan={() => {}}
            onOpenAlerts={() => handleSelectView('alerts')}
          />
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-[calc(7.25rem+env(safe-area-inset-bottom))] pt-5 sm:px-8 lg:pb-8">
            <DashboardView
              state={bootCachedState}
              alerts={bootAlerts}
              onNavigate={(v) => handleSelectView(v)}
              onOpenPaymentModal={() => {}}
              onOpenNewLoan={() => {}}
              onOpenNewTransaction={() => {}}
              onOpenTransfer={() => {}}
            />
          </main>
        </div>
        <BottomNavBar
          activeView={activeView}
          onSelectView={(v) => handleSelectView(v)}
          onOpenQuickAdd={() => {}}
          onOpenMore={() => {}}
        />
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F4F6FB] dark:bg-[#070B14]">
        <header className="flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 sm:px-8 dark:border-slate-800/80 dark:bg-[#0B1120]/90">
          <div className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20">
              <BarChart3 className="h-5 w-5" />
            </span>
            <span>Kaudal</span>
          </div>
          <div className="h-9 w-28 rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
        </header>
        <div className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 sm:px-8">
          <div className="h-44 w-full rounded-2xl bg-gradient-to-br from-[#0B1021] via-[#131D3B] to-[#1E1B4B] p-6">
            <div className="h-3 w-32 rounded bg-white/10" />
            <div className="mt-4 h-9 w-52 rounded-lg bg-white/15" />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="h-64 rounded-2xl border border-slate-200/70 bg-white lg:col-span-7 dark:border-slate-800/70 dark:bg-[#0E1525]" />
            <div className="h-64 rounded-2xl border border-slate-200/70 bg-white lg:col-span-5 dark:border-slate-800/70 dark:bg-[#0E1525]" />
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F4F6FB] p-4 dark:bg-[#070B14]">
        <div className="pointer-events-none absolute -top-36 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-indigo-500/15 blur-3xl" />

        <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xl shadow-slate-900/5 dark:border-slate-800/80 dark:bg-[#0E1525]">
          <div className="bg-gradient-to-br from-[#0B1021] via-[#131D3B] to-[#1E1B4B] p-7 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
                <BarChart3 className="h-5 w-5" />
              </span>
              <div>
                <div className="font-display text-xl font-bold tracking-tight">
                  Kaudal
                </div>
                <div className="text-[11px] font-medium text-indigo-300">
                  Control Financiero Inteligente
                </div>
              </div>
            </div>

            <h1 className="mt-6 font-display text-2xl font-bold leading-snug tracking-tight">
              Tus finanzas, préstamos y suscripciones en un solo lugar
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Inicia sesión una sola vez y trabaja al instante con caché local y sincronización en la nube.
            </p>
          </div>

          <div className="p-7">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  <Wallet className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Cuentas y Flujo</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Bancos, cajas y reportes por fecha
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  <Landmark className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Préstamos y Pagos</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Por cobrar, por pagar y suscripciones
                </div>
              </div>
            </div>

            {authError && (
              <div className="mt-4 space-y-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                <p>{authError}</p>
                {typeof window !== 'undefined' && window.self === window.top && (
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={handleGoogleRedirectSignIn}
                    className="font-semibold underline underline-offset-2 hover:text-rose-900 dark:hover:text-rose-100"
                  >
                    ¿No se abre la ventana? Probar por redirección
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleSignIn}
              className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#ffffff"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
                />
              </svg>
              <span>
                {signingIn ? 'Conectando...' : 'Continuar con Google'}
              </span>
            </button>

            <div className="mt-3">
              <PWAInstallButton variant="card" />
            </div>

            <div className="mt-5 border-t border-slate-100 pt-3.5 text-center text-[11px] text-slate-400 dark:border-slate-800/80 dark:text-slate-500">
              Creada por{' '}
              <a
                href="https://nexowear.net"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-indigo-600 transition-colors hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
              >
                Nexowear.net
              </a>
            </div>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  if (isPinLocked && securitySettings.pinEnabled && securitySettings.pinHash) {
    return (
      <PinLockScreen
        userId={user.uid}
        userEmail={user.email}
        userName={user.displayName}
        inactivityMinutes={securitySettings.inactivityMinutes || 15}
        onVerifyPin={handleVerifyPin}
        onBiometricUnlock={handleBiometricUnlock}
        onForgotPin={handleForgotPin}
        onSignOut={handleSignOut}
      />
    );
  }

  const isEmptyWorkspace =
    firestoreReady &&
    accounts.length === 0 &&
    transactions.length === 0 &&
    loans.length === 0 &&
    subscriptions.length === 0;

  const isFirstSyncEmpty =
    !firestoreReady &&
    accounts.length === 0 &&
    transactions.length === 0 &&
    loans.length === 0 &&
    subscriptions.length === 0;

  return (
    <div className="flex min-h-screen bg-[#F4F6FB] text-slate-900 dark:bg-[#070B14] dark:text-slate-100">
      <Sidebar
        activeView={activeView}
        onSelectView={(v) => handleSelectView(v)}
        alertCount={alerts.length}
        criticalCount={criticalCount}
        darkMode={darkMode}
        pinEnabled={Boolean(securitySettings.pinEnabled)}
        onToggleDark={() => setDarkMode((d) => !d)}
        onOpenDataModal={() => setShowDataModal(true)}
        onOpenSecurityModal={(tab = 'pin') => setSecurityModalTab(tab)}
        onOpenWeeklyReport={() => setShowWeeklyReportModal(true)}
        onOpenExchangeRates={() => setShowExchangeRatesModal(true)}
        onOpenRecurringModal={(tab = 'templates') => setRecurringModalTab(tab)}
        onLockNow={handleLockNow}
        userEmail={user.email}
        userName={user.displayName}
        onSignOut={handleSignOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeView={activeView}
          currency={currency}
          alertCount={alerts.length}
          darkMode={darkMode}
          pinEnabled={Boolean(securitySettings.pinEnabled)}
          onToggleDark={() => setDarkMode((d) => !d)}
          onChangeCurrency={handleChangeCurrency}
          onOpenNewTransaction={() =>
            setTxModalTarget({ mode: 'new', type: 'expense' })
          }
          onOpenNewLoan={() =>
            setLoanModalTarget({ mode: 'new', direction: 'received' })
          }
          onOpenAlerts={() => handleSelectView('alerts')}
          onOpenSecurityModal={() => setSecurityModalTab('pin')}
          onOpenExchangeRates={() => setShowExchangeRatesModal(true)}
          onOpenGlobalSearch={() => setShowGlobalSearch(true)}
          onLockNow={handleLockNow}
        />

        <main className="print-full mx-auto w-full max-w-7xl flex-1 px-4 pb-[calc(7.25rem+env(safe-area-inset-bottom))] pt-5 sm:px-8 lg:pb-8">
          <>
            {!installBannerDismissed && (
              <PWAInstallButton
                variant="banner"
                onDismissBanner={() => {
                  setInstallBannerDismissed(true);
                  try {
                    localStorage.setItem('kaudal-pwa-banner-dismissed', '1');
                  } catch {
                    // ignore
                  }
                }}
              />
            )}

            {isFirstSyncEmpty && (
              <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-500 dark:border-slate-800/80 dark:bg-[#0E1525] dark:text-slate-400">
                <span>Actualizando tu espacio financiero...</span>
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              </div>
            )}

            {isEmptyWorkspace && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-200/80 bg-white p-5 shadow-sm dark:border-indigo-900/40 dark:bg-[#0E1525]">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Tu cuenta está lista
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Empieza agregando tus cuentas bancarias y efectivo, o carga un portafolio de ejemplo para explorar gráficos al instante.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAccountModalTarget({ mode: 'new' })}
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-400 hover:bg-indigo-50/40 whitespace-nowrap dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
                  >
                    <Wallet className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <span>Crear primera cuenta</span>
                  </button>
                  <button
                    type="button"
                    disabled={seedingDemo}
                    onClick={handleLoadDemoData}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap dark:bg-indigo-500 dark:hover:bg-indigo-600"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>{seedingDemo ? 'Cargando...' : 'Cargar datos de ejemplo'}</span>
                  </button>
                </div>
              </div>
            )}

              {activeView === 'dashboard' && (
                <DashboardView
                  state={state}
                  alerts={alerts}
                  onNavigate={(v) => handleSelectView(v)}
                  onOpenPaymentModal={(loan, installment) =>
                    setPaymentTarget({ loan, installment })
                  }
                  onOpenNewLoan={(dir) =>
                    setLoanModalTarget({
                      mode: 'new',
                      direction: dir ?? 'received',
                    })
                  }
                  onOpenNewTransaction={(defaultType) =>
                    setTxModalTarget({
                      mode: 'new',
                      type: defaultType ?? 'expense',
                    })
                  }
                  onEditTransaction={(tx) =>
                    setTxModalTarget({ mode: 'edit', tx })
                  }
                  onOpenTransfer={() => setShowTransferModal(true)}
                  onOpenWeeklyReport={() => setShowWeeklyReportModal(true)}
                  onRunQuickTemplate={handleRunQuickTemplate}
                  onOpenRecurringModal={(tab = 'templates') =>
                    setRecurringModalTab(tab)
                  }
                  onOpenBudgets={() => setShowBudgetsModal(true)}
                  isMondayReportDue={Boolean(
                    weeklyReportSettings.enabled && isTodayMonday
                  )}
                />
              )}

              {activeView === 'accounts' && (
                <AccountsView
                  state={state}
                  onOpenNewAccount={() => setAccountModalTarget({ mode: 'new' })}
                  onEditAccount={(account) =>
                    setAccountModalTarget({ mode: 'edit', account })
                  }
                  onOpenTransfer={() => setShowTransferModal(true)}
                  onOpenReconcileAccount={(acc) => setReconcileAccountTarget(acc)}
                  onViewAccountMovements={(accountId) =>
                    handleSelectView('transactions', accountId)
                  }
                  onOpenNewGoal={() => setGoalModalTarget({ mode: 'new' })}
                  onEditGoal={(goal) =>
                    setGoalModalTarget({ mode: 'edit', goal })
                  }
                  onDepositGoal={handleDepositGoal}
                  onOpenExchangeRates={() => setShowExchangeRatesModal(true)}
                />
              )}

              {activeView === 'loans' && (
                <LoansView
                  state={state}
                  initialFilter={loansFilter}
                  onOpenNewLoan={(dir) =>
                    setLoanModalTarget({
                      mode: 'new',
                      direction: dir ?? 'received',
                    })
                  }
                  onEditLoan={(loan) =>
                    setLoanModalTarget({ mode: 'edit', loan })
                  }
                  onOpenPaymentModal={(loan, installment) =>
                    setPaymentTarget({ loan, installment })
                  }
                  onOpenPostponeLoan={(loan, installment) =>
                    setPostponeTarget({ loan, installment })
                  }
                  onDeleteLoan={handleDeleteLoan}
                  onOpenReceipt={(receipt) => setReceiptModalData(receipt)}
                />
              )}

              {activeView === 'subscriptions' && (
                <SubscriptionsView
                  state={state}
                  onOpenNewSubscription={() =>
                    setSubscriptionModalTarget({ mode: 'new' })
                  }
                  onEditSubscription={(sub) =>
                    setSubscriptionModalTarget({ mode: 'edit', subscription: sub })
                  }
                  onDebitNow={handleDebitSubscriptionNow}
                  onChangeAccount={handleChangeSubscriptionAccount}
                  onToggleAutoDebit={handleToggleSubscriptionAutoDebit}
                  onChangeStatus={handleChangeSubscriptionStatus}
                  onDeleteSubscription={handleDeleteSubscription}
                />
              )}

              {activeView === 'transactions' && (
                <TransactionsView
                  state={state}
                  initialAccountFilter={txAccountFilter}
                  onAccountFilterChange={setTxAccountFilter}
                  onOpenNewTransaction={() =>
                    setTxModalTarget({ mode: 'new', type: 'expense' })
                  }
                  onEditTransaction={(tx) =>
                    setTxModalTarget({ mode: 'edit', tx })
                  }
                  onDuplicateTransaction={(tx) =>
                    setTxModalTarget({ mode: 'new', type: tx.type, prefill: tx })
                  }
                  onDeleteTransaction={handleDeleteTransaction}
                  onOpenNewAccount={() => setAccountModalTarget({ mode: 'new' })}
                  onEditAccount={(account) =>
                    setAccountModalTarget({ mode: 'edit', account })
                  }
                  onOpenTransfer={() => setShowTransferModal(true)}
                  onRunQuickTemplate={handleRunQuickTemplate}
                  onOpenRecurringModal={(tab = 'templates') =>
                    setRecurringModalTab(tab)
                  }
                  onOpenBankImport={() => setShowBankImportModal(true)}
                  onOpenCustomCategories={() => setShowCategoriesModal(true)}
                  onOpenBudgets={() => setShowBudgetsModal(true)}
                  onBulkUpdateCategory={handleBulkUpdateTransactionsCategory}
                  onBulkAddTag={handleBulkAddTagToTransactions}
                  onBulkDeleteTransactions={handleBulkDeleteTransactions}
                />
              )}

              {activeView === 'analytics' && (
                <ReportsAnalyticsView
                  state={state}
                  initialTab={analyticsTab}
                />
              )}

              {activeView === 'alerts' && (
                <AlertsCalendarView
                  state={state}
                  alerts={alerts}
                  onUpdateAlertSettings={handleUpdateAlertSettings}
                  onDismissAlert={handleDismissAlert}
                  onRestoreDismissedAlerts={handleRestoreDismissedAlerts}
                  onOpenPaymentModal={(loan, installment) =>
                    setPaymentTarget({ loan, installment })
                  }
                  onOpenSubscriptions={() => handleSelectView('subscriptions')}
                  onTestLoanPush={() =>
                    sendTestLoanPushNotification({
                      loans,
                      currency,
                      alertSettings,
                      todayISO,
                    })
                  }
                  onSendDueLoanPushNow={() =>
                    deliverLoanDuePushNotifications({
                      uid: user.uid,
                      loans,
                      currency,
                      alertSettings,
                      todayISO,
                      force: true,
                    })
                  }
                />
              )}
            </>
        </main>
      </div>

      {/* Mobile Fixed Bottom Bar matching Screenshots */}
      <BottomNavBar
        activeView={activeView}
        onSelectView={(v) => handleSelectView(v)}
        onOpenQuickAdd={() => setShowQuickAddSheet(true)}
        onOpenMore={() => setShowMoreModal(true)}
      />

      {/* Quick-Add Action Sheet from Central '+' FAB */}
      {showQuickAddSheet && (
        <div
          onClick={() => setShowQuickAddSheet(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl border border-white/60 bg-white/85 px-5 pb-6 pt-3 shadow-[0_-12px_40px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl backdrop-saturate-150 sm:rounded-3xl sm:p-6 dark:border-white/15 dark:bg-[#0E1525]/85 dark:shadow-[0_-12px_44px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.12)]"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300/80 sm:hidden dark:bg-slate-600/80" />
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Registrar nuevo
              </h2>
              <button
                type="button"
                onClick={() => setShowQuickAddSheet(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100/80 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowQuickAddSheet(false);
                  setTxModalTarget({ mode: 'new', type: 'expense' });
                }}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-left transition-colors hover:border-rose-400 hover:bg-rose-50/40 dark:border-slate-800 dark:bg-[#151F34] dark:hover:border-rose-500"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white shadow-sm">
                  <Minus className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Nuevo Gasto
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowQuickAddSheet(false);
                  setTxModalTarget({ mode: 'new', type: 'income' });
                }}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-left transition-colors hover:border-emerald-500 hover:bg-emerald-50/40 dark:border-slate-800 dark:bg-[#151F34] dark:hover:border-emerald-500"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                  <Plus className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Nuevo Ingreso
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowQuickAddSheet(false);
                  setLoanModalTarget({ mode: 'new', direction: 'received' });
                }}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-left transition-colors hover:border-amber-400 hover:bg-amber-50/40 dark:border-slate-800 dark:bg-[#151F34] dark:hover:border-amber-500"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm">
                  <Landmark className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Préstamo Recibido
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowQuickAddSheet(false);
                  setLoanModalTarget({ mode: 'new', direction: 'granted' });
                }}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-[#151F34] dark:hover:border-indigo-500"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                  <Users className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Préstamo Otorgado
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowQuickAddSheet(false);
                  setAccountModalTarget({ mode: 'new' });
                }}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-[#151F34] dark:hover:border-indigo-500"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-700">
                  <Wallet className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Cuenta / Efectivo
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowQuickAddSheet(false);
                  setShowTransferModal(true);
                }}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-left transition-colors hover:border-sky-400 hover:bg-sky-50/40 dark:border-slate-800 dark:bg-[#151F34] dark:hover:border-sky-500"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
                  <ArrowRightLeft className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Transferir Saldo
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowQuickAddSheet(false);
                  setSubscriptionModalTarget({ mode: 'new' });
                }}
                className="col-span-2 flex min-h-[60px] items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-left transition-colors hover:border-indigo-500 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-[#151F34] dark:hover:border-indigo-500"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1021] to-indigo-700 text-white">
                  <CreditCard className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Nueva Suscripción Recurrente
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Elige la cuenta donde se debitará automáticamente
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {showMoreModal && (
        <MoreSectionsModal
          darkMode={darkMode}
          currency={currency}
          pinEnabled={Boolean(securitySettings.pinEnabled)}
          onToggleDark={() => setDarkMode((d) => !d)}
          onChangeCurrency={handleChangeCurrency}
          onSelectView={handleSelectView}
          onOpenDataModal={() => setShowDataModal(true)}
          onOpenSecurityModal={(tab = 'pin') => setSecurityModalTab(tab)}
          onOpenWeeklyReport={() => setShowWeeklyReportModal(true)}
          onOpenExchangeRates={() => setShowExchangeRatesModal(true)}
          onOpenRecurringModal={(tab = 'templates') => setRecurringModalTab(tab)}
          onOpenBudgets={() => setShowBudgetsModal(true)}
          onLockNow={handleLockNow}
          onClose={() => setShowMoreModal(false)}
        />
      )}

      {securityModalTab && (
        <SecurityAndReportsModal
          userId={user.uid}
          userEmail={user.email}
          securitySettings={securitySettings}
          weeklyReportSettings={weeklyReportSettings}
          initialTab={securityModalTab}
          onSaveSecuritySettings={handleSaveSecuritySettings}
          onSaveWeeklyReportSettings={handleSaveWeeklyReportSettings}
          onLockNow={handleLockNow}
          onOpenWeeklyReportNow={() => setShowWeeklyReportModal(true)}
          onTestWeeklyNotification={handleTestWeeklyNotification}
          onClose={() => setSecurityModalTab(null)}
        />
      )}

      {showWeeklyReportModal && (
        <WeeklyReportModal
          state={state}
          recipientEmail={user.email}
          onClose={() => setShowWeeklyReportModal(false)}
        />
      )}

      {/* Domain Modals */}
      {loanModalTarget && (
        <NewLoanModal
          currency={currency}
          accounts={accounts}
          exchangeRates={exchangeRates}
          initialDirection={loanModalTarget.direction ?? 'received'}
          editingLoan={loanModalTarget.loan}
          onClose={() => setLoanModalTarget(null)}
          onSave={handleSaveLoan}
        />
      )}

      {txModalTarget && (
        <NewTransactionModal
          currency={currency}
          accounts={accounts}
          customCategories={customCategories}
          budgets={budgets}
          transactions={transactions}
          exchangeRates={exchangeRates}
          categorizationRules={categorizationRules}
          initialType={txModalTarget.type ?? 'expense'}
          editingTransaction={txModalTarget.tx}
          prefillTransaction={txModalTarget.prefill}
          onOpenCustomCategories={() => setShowCategoriesModal(true)}
          onClose={() => setTxModalTarget(null)}
          onSave={handleSaveTransaction}
        />
      )}

      {goalModalTarget && (
        <SavingsGoalModal
          currency={currency}
          accounts={accounts}
          editingGoal={goalModalTarget.goal}
          onSave={handleSaveGoal}
          onDelete={handleDeleteGoal}
          onClose={() => setGoalModalTarget(null)}
        />
      )}

      {receiptModalData && (
        <PaymentReceiptModal
          receipt={receiptModalData}
          currency={currency}
          onClose={() => setReceiptModalData(null)}
        />
      )}

      {accountModalTarget && (
        <AccountModal
          currency={currency}
          editingAccount={accountModalTarget.account}
          onSave={handleSaveAccount}
          onDelete={handleDeleteAccount}
          onClose={() => setAccountModalTarget(null)}
        />
      )}

      {reconcileAccountTarget && (
        <ReconcileAccountModal
          account={reconcileAccountTarget}
          baseCurrency={currency}
          onConfirm={handleReconcileAccount}
          onClose={() => setReconcileAccountTarget(null)}
        />
      )}

      {subscriptionModalTarget && (
        <SubscriptionModal
          currency={currency}
          accounts={accounts}
          customCategories={customCategories}
          editingSubscription={subscriptionModalTarget.subscription}
          onSave={handleSaveSubscription}
          onClose={() => setSubscriptionModalTarget(null)}
        />
      )}

      {showTransferModal && (
        <TransferAccountsModal
          accounts={accounts}
          currency={currency}
          exchangeRates={exchangeRates}
          onTransfer={handleTransferAccounts}
          onClose={() => setShowTransferModal(false)}
        />
      )}

      {paymentTarget && (
        <RecordLoanPaymentModal
          loan={paymentTarget.loan}
          installment={paymentTarget.installment}
          accounts={accounts}
          currency={currency}
          exchangeRates={exchangeRates}
          onClose={() => setPaymentTarget(null)}
          onConfirm={handleConfirmLoanPayment}
        />
      )}

      {postponeTarget && (
        <PostponeLoanModal
          loan={postponeTarget.loan}
          installment={postponeTarget.installment}
          currency={currency}
          onClose={() => setPostponeTarget(null)}
          onConfirm={handlePostponeLoan}
        />
      )}

      {showExchangeRatesModal && (
        <ExchangeRatesModal
          baseCurrency={currency}
          exchangeRates={exchangeRates}
          onSave={handleSaveExchangeRates}
          onClose={() => setShowExchangeRatesModal(false)}
        />
      )}

      {recurringModalTab && (
        <RecurringAndTemplatesModal
          initialTab={recurringModalTab}
          currency={currency}
          accounts={accounts}
          customCategories={customCategories}
          quickTemplates={quickTemplates}
          recurringRules={recurringRules}
          categorizationRules={categorizationRules}
          onSaveTemplates={handleSaveQuickTemplates}
          onRunTemplate={handleRunQuickTemplate}
          onSaveRecurringRules={handleSaveRecurringRules}
          onRunRecurringNow={handleRunRecurringRuleNow}
          onSaveCategorizationRules={handleSaveCategorizationRules}
          onClose={() => setRecurringModalTab(null)}
        />
      )}

      {showCategoriesModal && (
        <CustomCategoriesModal
          customCategories={customCategories}
          onSave={handleSaveCustomCategories}
          onClose={() => setShowCategoriesModal(false)}
        />
      )}

      {showBudgetsModal && (
        <BudgetsModal
          currency={currency}
          budgets={budgets}
          transactions={transactions}
          accounts={accounts}
          exchangeRates={exchangeRates}
          customCategories={customCategories}
          onSaveBudget={handleSaveBudget}
          onDeleteBudget={handleDeleteBudget}
          onClose={() => setShowBudgetsModal(false)}
        />
      )}

      {showDataModal && (
        <DataBackupModal
          state={state}
          onImportState={handleImportState}
          onRestoreDemo={handleLoadDemoData}
          onClearAll={handleClearAll}
          onClose={() => setShowDataModal(false)}
        />
      )}

      {showBankImportModal && (
        <BankStatementImportModal
          accounts={accounts}
          existingTransactions={transactions}
          baseCurrency={currency}
          customCategories={customCategories}
          categorizationRules={categorizationRules}
          onImport={handleBulkImportTransactions}
          onClose={() => setShowBankImportModal(false)}
        />
      )}

      {showGlobalSearch && (
        <GlobalSearchModal
          state={state}
          todayISO={todayISO}
          onClose={() => setShowGlobalSearch(false)}
          onNavigate={handleSelectView}
          onSelectTransaction={(tx) => setTxModalTarget({ mode: 'edit', tx })}
          onSelectLoan={(loan) => {
            setActiveView('loans');
            setLoansFilter(loan.direction);
          }}
          onSelectSubscription={(subscription) =>
            setSubscriptionModalTarget({ mode: 'edit', subscription })
          }
          onSelectAccount={(account) =>
            setAccountModalTarget({ mode: 'edit', account })
          }
        />
      )}

      {toastMessage && (
        <div className="no-print fixed bottom-24 right-4 z-50 flex items-center gap-3 rounded-2xl bg-[#0B1021]/95 px-4 py-2.5 text-xs font-medium text-white shadow-xl ring-1 ring-indigo-500/35 backdrop-blur-md lg:bottom-5">
          <span>{toastMessage}</span>
          {pendingUndo && (
            <button
              type="button"
              disabled={undoBusy}
              onClick={() => void handleUndoDelete()}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-indigo-500 px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-indigo-400 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Deshacer</span>
            </button>
          )}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
