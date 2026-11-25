import { FinanceState, Loan, Subscription } from '../types/finance';
import { getTodayISO } from '../utils/financeMath';

function shiftDays(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function shiftMonths(baseISO: string, deltaMonths: number, dayOfMonth?: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1 + deltaMonths, dayOfMonth ?? d);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function createSeedState(): FinanceState {
  const today = getTodayISO();

  const makeSimpleLoan = (params: {
    id: string;
    title: string;
    counterparty: string;
    direction: 'received' | 'granted';
    principal: number;
    interest: number;
    dueDate: string;
    paidAmount?: number;
    notes?: string;
    category: string;
  }): Loan => {
    const total = params.principal + params.interest;
    const paid = params.paidAmount ?? 0;
    return {
      id: params.id,
      title: params.title,
      counterparty: params.counterparty,
      direction: params.direction,
      principalAmount: params.principal,
      annualInterestRate: 0,
      termCount: 1,
      frequency: 'monthly',
      amortizationType: 'simple',
      startDate: today,
      firstPaymentDate: params.dueDate,
      graceDays: 0,
      category: params.category,
      notes: params.notes,
      extraPrepaymentsTotal: 0,
      installments: [
        {
          id: `${params.id}-inst-1`,
          installmentNumber: 1,
          dueDate: params.dueDate,
          principal: params.principal,
          interest: params.interest,
          totalAmount: total,
          paidAmount: paid,
          remainingBalanceAfter: 0,
          status:
            paid >= total - 0.01 ? 'paid' : paid > 0 ? 'partial' : 'pending',
        },
      ],
    };
  };

  const loan1 = makeSimpleLoan({
    id: 'loan-hipoteca-eq',
    title: 'Equipamiento Estudio',
    counterparty: 'Banco Santander',
    direction: 'received',
    principal: 4500,
    interest: 320,
    dueDate: shiftDays(today, 5),
    paidAmount: 1500,
    category: 'Pago de Préstamos',
    notes: 'Financiamiento de estaciones de trabajo.',
  });

  const loan2 = makeSimpleLoan({
    id: 'loan-tarjeta-rot',
    title: 'Línea de Crédito Negocio',
    counterparty: 'BBVA Empresas',
    direction: 'received',
    principal: 2200,
    interest: 180,
    dueDate: shiftDays(today, -3),
    category: 'Pago de Préstamos',
    notes: 'Pago único acordado.',
  });

  const loan3 = makeSimpleLoan({
    id: 'loan-vehiculo',
    title: 'Préstamo Personal',
    counterparty: 'Caja Sur',
    direction: 'received',
    principal: 1800,
    interest: 120,
    dueDate: shiftDays(today, 14),
    category: 'Pago de Préstamos',
  });

  const loan4 = makeSimpleLoan({
    id: 'loan-otorgado-1',
    title: 'Préstamo a Carlos Mendoza',
    counterparty: 'Carlos Mendoza',
    direction: 'granted',
    principal: 2800,
    interest: 200,
    dueDate: shiftDays(today, 4),
    category: 'Préstamos Otorgados',
    notes: 'Acuerdo directo a fecha fija.',
  });

  // Multi-month realistic transactions across last 5 months + current month
  const transactions = [
    // Current month
    {
      id: 'tx-101',
      date: shiftMonths(today, 0, 1),
      description: 'Honorarios Consultoría Mensual',
      amount: 4650,
      type: 'income' as const,
      category: 'Salario y Honorarios' as const,
      recurring: true,
    },
    {
      id: 'tx-102',
      date: shiftMonths(today, 0, 3),
      description: 'Arriendo Oficina & Vivienda',
      amount: 1280,
      type: 'expense' as const,
      category: 'Vivienda y Servicios' as const,
      recurring: true,
    },
    {
      id: 'tx-103',
      date: shiftMonths(today, 0, 6),
      description: 'Supermercado y Provisiones',
      amount: 490,
      type: 'expense' as const,
      category: 'Alimentación' as const,
    },
    {
      id: 'tx-104',
      date: shiftMonths(today, 0, 8),
      description: 'Licencias Software y Cloud',
      amount: 340,
      type: 'expense' as const,
      category: 'Operación y Negocio' as const,
      recurring: true,
    },
    {
      id: 'tx-105',
      date: shiftMonths(today, 0, 11),
      description: 'Dividendos ETF S&P 500',
      amount: 420,
      type: 'income' as const,
      category: 'Inversiones y Dividendos' as const,
    },
    {
      id: 'tx-106',
      date: shiftMonths(today, 0, 14),
      description: 'Combustible y Peajes',
      amount: 215,
      type: 'expense' as const,
      category: 'Transporte' as const,
    },
    // -1 month
    {
      id: 'tx-201',
      date: shiftMonths(today, -1, 1),
      description: 'Honorarios Consultoría Mensual',
      amount: 4650,
      type: 'income' as const,
      category: 'Salario y Honorarios' as const,
      recurring: true,
    },
    {
      id: 'tx-202',
      date: shiftMonths(today, -1, 10),
      description: 'Cobro Cuota #1 Carlos Mendoza',
      amount: 368.67,
      type: 'income' as const,
      category: 'Cobro de Préstamos' as const,
      loanId: 'loan-otorgado-1',
    },
    {
      id: 'tx-203',
      date: shiftMonths(today, -1, 3),
      description: 'Arriendo Oficina & Vivienda',
      amount: 1280,
      type: 'expense' as const,
      category: 'Vivienda y Servicios' as const,
      recurring: true,
    },
    {
      id: 'tx-204',
      date: shiftMonths(today, -1, 15),
      description: 'Cuota Crédito Equipamiento Estudio',
      amount: 681.25,
      type: 'expense' as const,
      category: 'Pago de Préstamos' as const,
      loanId: 'loan-hipoteca-eq',
    },
    {
      id: 'tx-205',
      date: shiftMonths(today, -1, 18),
      description: 'Alimentación y Restaurantes',
      amount: 610,
      type: 'expense' as const,
      category: 'Alimentación' as const,
    },
    {
      id: 'tx-206',
      date: shiftMonths(today, -1, 20),
      description: 'Seguro Médico y Póliza',
      amount: 295,
      type: 'expense' as const,
      category: 'Salud y Seguros' as const,
      recurring: true,
    },
    // -2 months
    {
      id: 'tx-301',
      date: shiftMonths(today, -2, 1),
      description: 'Honorarios Consultoría Mensual',
      amount: 4400,
      type: 'income' as const,
      category: 'Salario y Honorarios' as const,
      recurring: true,
    },
    {
      id: 'tx-302',
      date: shiftMonths(today, -2, 12),
      description: 'Proyecto Auditoría Externa',
      amount: 1150,
      type: 'income' as const,
      category: 'Otros Ingresos' as const,
    },
    {
      id: 'tx-303',
      date: shiftMonths(today, -2, 3),
      description: 'Arriendo Oficina & Vivienda',
      amount: 1280,
      type: 'expense' as const,
      category: 'Vivienda y Servicios' as const,
    },
    {
      id: 'tx-304',
      date: shiftMonths(today, -2, 15),
      description: 'Cuota Crédito Equipamiento + Vehículo',
      amount: 1210,
      type: 'expense' as const,
      category: 'Pago de Préstamos' as const,
    },
    {
      id: 'tx-305',
      date: shiftMonths(today, -2, 22),
      description: 'Alimentación y Mercado',
      amount: 540,
      type: 'expense' as const,
      category: 'Alimentación' as const,
    },
    // -3 months
    {
      id: 'tx-401',
      date: shiftMonths(today, -3, 1),
      description: 'Honorarios Consultoría Mensual',
      amount: 4400,
      type: 'income' as const,
      category: 'Salario y Honorarios' as const,
    },
    {
      id: 'tx-402',
      date: shiftMonths(today, -3, 5),
      description: 'Arriendo + Servicios Públicos',
      amount: 1340,
      type: 'expense' as const,
      category: 'Vivienda y Servicios' as const,
    },
    {
      id: 'tx-403',
      date: shiftMonths(today, -3, 15),
      description: 'Cuotas Mensuales Préstamos',
      amount: 990,
      type: 'expense' as const,
      category: 'Pago de Préstamos' as const,
    },
    {
      id: 'tx-404',
      date: shiftMonths(today, -3, 21),
      description: 'Alimentación y Ocio',
      amount: 720,
      type: 'expense' as const,
      category: 'Alimentación' as const,
    },
    // -4 months
    {
      id: 'tx-501',
      date: shiftMonths(today, -4, 1),
      description: 'Honorarios Consultoría Mensual',
      amount: 4250,
      type: 'income' as const,
      category: 'Salario y Honorarios' as const,
    },
    {
      id: 'tx-502',
      date: shiftMonths(today, -4, 4),
      description: 'Arriendo + Servicios',
      amount: 1290,
      type: 'expense' as const,
      category: 'Vivienda y Servicios' as const,
    },
    {
      id: 'tx-503',
      date: shiftMonths(today, -4, 16),
      description: 'Cuotas Préstamos + Alimentación',
      amount: 1180,
      type: 'expense' as const,
      category: 'Pago de Préstamos' as const,
    },
  ];

  return {
    currency: 'USD',
    accounts: [
      {
        id: 'acc-banco-1',
        name: 'Cuenta Corriente',
        type: 'bank',
        balance: 3420,
        institution: 'BBVA',
        accentColor: '#2563EB',
      },
      {
        id: 'acc-banco-2',
        name: 'Cuenta Ahorros',
        type: 'savings',
        balance: 2850,
        institution: 'Santander',
        accentColor: '#0D9488',
      },
      {
        id: 'acc-efectivo',
        name: 'Efectivo en Caja',
        type: 'cash',
        balance: 640,
        institution: 'Caja física',
        accentColor: '#D97706',
      },
    ],
    transactions,
    loans: [loan1, loan2, loan3, loan4],
    subscriptions: [
      {
        id: 'sub-cloud-adobe',
        name: 'Creative Cloud Pro',
        provider: 'Adobe',
        amount: 54.99,
        cycle: 'monthly',
        billingDay: Number(shiftDays(today, 2).slice(-2)),
        nextBillingDate: shiftDays(today, 2),
        accountId: 'acc-banco-1',
        category: 'Suscripciones',
        autoDebit: true,
        status: 'active',
        notes: 'Licencia de diseño y edición.',
      },
      {
        id: 'sub-icloud-storage',
        name: 'iCloud+ 2TB',
        provider: 'Apple',
        amount: 9.99,
        cycle: 'monthly',
        billingDay: Number(shiftDays(today, 8).slice(-2)),
        nextBillingDate: shiftDays(today, 8),
        accountId: 'acc-banco-1',
        category: 'Suscripciones',
        autoDebit: true,
        status: 'active',
      },
      {
        id: 'sub-gym-smart',
        name: 'Membresía Gimnasio',
        provider: 'SmartFit Black',
        amount: 34.0,
        cycle: 'monthly',
        billingDay: Number(shiftDays(today, 14).slice(-2)),
        nextBillingDate: shiftDays(today, 14),
        accountId: 'acc-banco-2',
        category: 'Salud y Seguros',
        autoDebit: false,
        status: 'active',
      },
      {
        id: 'sub-streaming-4k',
        name: 'Plan Familiar 4K',
        provider: 'Netflix',
        amount: 19.99,
        cycle: 'monthly',
        billingDay: Number(shiftDays(today, 19).slice(-2)),
        nextBillingDate: shiftDays(today, 19),
        accountId: 'acc-banco-1',
        category: 'Ocio y Educación',
        autoDebit: true,
        status: 'active',
      },
    ] as Subscription[],
    budgets: [
      { category: 'Vivienda y Servicios', monthlyLimit: 1400 },
      { category: 'Alimentación', monthlyLimit: 550 },
      { category: 'Transporte', monthlyLimit: 300 },
      { category: 'Operación y Negocio', monthlyLimit: 500 },
      { category: 'Ocio y Educación', monthlyLimit: 250 },
    ],
    alertSettings: {
      daysBeforeDue: 7,
      enableLiquidityRiskAlert: true,
      maxDebtToIncomePct: 35,
      enableBudgetAlerts: true,
    },
    dismissedAlertIds: [],
  };
}
