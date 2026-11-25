export type CurrencyCode = 'USD' | 'NIO';

export type ExchangeRates = Partial<Record<CurrencyCode, number>>;

export type AccountType = 'bank' | 'savings' | 'cash' | 'wallet';

export interface FinancialAccount {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
  initialBalance?: number;
  institution?: string;
  accentColor: string;
  active?: boolean;
  currency?: CurrencyCode;
}

export type TransactionType = 'income' | 'expense';

export type TransactionCategory = string;

export interface CustomCategory {
  id: string;
  name: string;
  type: TransactionType;
  color: string;
  iconKey?: string;
  rule503020Bucket?: 'needs' | 'wants';
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number;
  type: TransactionType;
  category: TransactionCategory;
  accountId?: string;
  currency?: CurrencyCode;
  recurring?: boolean;
  loanId?: string;
  subscriptionId?: string;
  isTransfer?: boolean;
  transferGroupId?: string;
  transferAccountId?: string;
  notes?: string;
  tags?: string[];
  receiptDataUrl?: string;
}

export interface QuickTemplate {
  id: string;
  name: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: TransactionCategory;
  accountId?: string;
  currency?: CurrencyCode;
  notes?: string;
  tags?: string[];
}

export interface CategorizationRule {
  id: string;
  keyword: string;
  matchType: 'contains' | 'startsWith';
  type: TransactionType;
  category: TransactionCategory;
  accountId?: string;
  enabled: boolean;
}

export type RecurringCycle = 'monthly' | 'biweekly' | 'weekly';

export interface RecurringRule {
  id: string;
  name: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: TransactionCategory;
  accountId: string;
  cycle: RecurringCycle;
  billingDay: number;
  nextRunDate: string; // YYYY-MM-DD
  autoRun: boolean;
  status: 'active' | 'paused';
  lastRunDate?: string;
  currency?: CurrencyCode;
  notes?: string;
  tags?: string[];
}

export type SubscriptionCycle = 'monthly' | 'yearly' | 'weekly';
export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

export interface Subscription {
  id: string;
  name: string;
  provider: string;
  amount: number;
  cycle: SubscriptionCycle;
  billingDay: number; // 1..31
  nextBillingDate: string; // YYYY-MM-DD
  accountId: string;
  category: TransactionCategory;
  autoDebit: boolean;
  status: SubscriptionStatus;
  lastDebitedDate?: string;
  notes?: string;
}

export type LoanDirection = 'received' | 'granted'; // received = deuda por pagar, granted = préstamo otorgado por cobrar
export type AmortizationType = 'french' | 'german' | 'simple';
export type PaymentFrequency = 'monthly' | 'biweekly' | 'weekly';

export interface LoanPaymentEntry {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  accountId?: string;
  note?: string;
  receiptDataUrl?: string;
}

export interface LoanInstallment {
  id: string;
  installmentNumber: number;
  dueDate: string; // YYYY-MM-DD
  principal: number;
  interest: number;
  totalAmount: number;
  paidAmount: number;
  paidDate?: string;
  remainingBalanceAfter: number;
  status: 'pending' | 'partial' | 'paid';
  payments?: LoanPaymentEntry[];
}

export interface Loan {
  id: string;
  title: string;
  counterparty: string;
  direction: LoanDirection;
  principalAmount: number;
  annualInterestRate: number;
  termCount: number;
  frequency: PaymentFrequency;
  amortizationType: AmortizationType;
  startDate: string;
  firstPaymentDate: string;
  graceDays: number;
  category: string;
  currency?: CurrencyCode;
  notes?: string;
  phone?: string;
  tags?: string[];
  receiptDataUrl?: string;
  installments: LoanInstallment[];
  extraPrepaymentsTotal: number;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  accountId?: string;
  targetDate?: string;
  color: string;
}

export interface PaymentReceiptData {
  id: string;
  loanId: string;
  loanTitle: string;
  counterparty: string;
  direction: LoanDirection;
  paymentDate: string;
  amountPaid: number;
  previousBalance: number;
  remainingBalance: number;
  totalLoanAmount: number;
  totalPaidToDate: number;
  currency?: CurrencyCode;
  accountName?: string;
  note?: string;
  receiptDataUrl?: string;
  isSettled: boolean;
}

export interface CategoryBudget {
  category: TransactionCategory;
  monthlyLimit: number;
}

export interface AlertSettings {
  daysBeforeDue: number;
  enableLiquidityRiskAlert: boolean;
  maxDebtToIncomePct: number;
  enableBudgetAlerts: boolean;
  enableLoanPushNotifications?: boolean;
  notifyOverdueLoansPush?: boolean;
}

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface FinancialAlert {
  id: string;
  severity: AlertSeverity;
  category: 'overdue' | 'upcoming' | 'liquidity' | 'budget' | 'leverage' | 'subscription';
  title: string;
  description: string;
  amount?: number;
  currency?: CurrencyCode;
  dueDate?: string;
  loanId?: string;
  installmentId?: string;
  subscriptionId?: string;
  actionLabel?: string;
}

export interface SecuritySettings {
  pinEnabled: boolean;
  pinHash?: string;
  inactivityMinutes: number;
}

export interface WeeklyReportSettings {
  enabled: boolean;
  browserNotifications: boolean;
  autoOpenOnMonday: boolean;
  lastDeliveredWeekKey?: string;
  recipientEmail?: string;
}

export interface FinanceState {
  currency: CurrencyCode;
  exchangeRates?: ExchangeRates;
  accounts: FinancialAccount[];
  initialCashReserve?: number;
  transactions: Transaction[];
  loans: Loan[];
  subscriptions: Subscription[];
  budgets: CategoryBudget[];
  goals?: SavingsGoal[];
  quickTemplates?: QuickTemplate[];
  recurringRules?: RecurringRule[];
  customCategories?: CustomCategory[];
  categorizationRules?: CategorizationRule[];
  alertSettings: AlertSettings;
  dismissedAlertIds: string[];
  securitySettings?: SecuritySettings;
  weeklyReportSettings?: WeeklyReportSettings;
}

export type ActiveView =
  | 'dashboard'
  | 'accounts'
  | 'loans'
  | 'subscriptions'
  | 'transactions'
  | 'analytics'
  | 'alerts';
