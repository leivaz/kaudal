import React from 'react';
import {
  ArrowRightLeft,
  BarChart3,
  BellRing,
  Calendar,
  Coins,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  FileText,
  Gauge,
  Landmark,
  Lock,
  Moon,
  PiggyBank,
  Repeat,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { ActiveView, CurrencyCode } from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import { PWAInstallButton } from './PWAInstallButton';

interface MoreSectionsModalProps {
  darkMode: boolean;
  currency: CurrencyCode;
  pinEnabled?: boolean;
  onToggleDark: () => void;
  onChangeCurrency: (c: CurrencyCode) => void;
  onSelectView: (view: ActiveView, analyticsSubTab?: string) => void;
  onOpenDataModal: () => void;
  onOpenSecurityModal?: (tab?: 'pin' | 'report') => void;
  onOpenWeeklyReport?: () => void;
  onOpenExchangeRates?: () => void;
  onOpenRecurringModal?: (tab?: 'templates' | 'recurring' | 'categorization') => void;
  onOpenBudgets?: () => void;
  onLockNow?: () => void;
  onClose: () => void;
}

export const MoreSectionsModal: React.FC<MoreSectionsModalProps> = ({
  darkMode,
  currency,
  pinEnabled = false,
  onToggleDark,
  onChangeCurrency,
  onSelectView,
  onOpenDataModal,
  onOpenSecurityModal,
  onOpenWeeklyReport,
  onOpenExchangeRates,
  onOpenRecurringModal,
  onOpenBudgets,
  onLockNow,
  onClose,
}) => {
  const { hideAmounts, toggleHideAmounts } = usePrivacy();

  const items: {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    action: () => void;
  }[] = [
    {
      label: 'Por cobrar',
      icon: Users,
      action: () => onSelectView('loans', 'granted'),
    },
    {
      label: 'Metas de ahorro',
      icon: PiggyBank,
      action: () => onSelectView('accounts'),
    },
    {
      label: 'Análisis',
      icon: BarChart3,
      action: () => onSelectView('analytics', 'stats'),
    },
    {
      label: 'Suscripciones',
      icon: CreditCard,
      action: () => onSelectView('subscriptions'),
    },
    {
      label: 'Deudas y Préstamos',
      icon: Landmark,
      action: () => onSelectView('loans', 'received'),
    },
    ...(onOpenRecurringModal
      ? [
          {
            label: 'Plantillas 1-toque',
            icon: Zap,
            action: () => onOpenRecurringModal('templates'),
          },
          {
            label: 'Recurrentes auto',
            icon: Repeat,
            action: () => onOpenRecurringModal('recurring'),
          },
          {
            label: 'Auto-categoría',
            icon: Sparkles,
            action: () => onOpenRecurringModal('categorization'),
          },
        ]
      : [
          {
            label: 'Recurrentes',
            icon: Repeat,
            action: () => onSelectView('transactions'),
          },
        ]),
    ...(onOpenBudgets
      ? [
          {
            label: 'Presupuestos',
            icon: Gauge,
            action: onOpenBudgets,
          },
        ]
      : []),
    ...(onOpenExchangeRates
      ? [
          {
            label: 'Tasas de cambio',
            icon: ArrowRightLeft,
            action: onOpenExchangeRates,
          },
        ]
      : []),
    ...(onOpenWeeklyReport
      ? [
          {
            label: 'Reporte semanal',
            icon: FileText,
            action: onOpenWeeklyReport,
          },
        ]
      : []),
    ...(onOpenSecurityModal
      ? [
          {
            label: pinEnabled ? 'PIN activo (15m)' : 'PIN seguridad',
            icon: ShieldCheck,
            action: () => onOpenSecurityModal('pin'),
          },
        ]
      : []),
    {
      label: 'Alertas y Calendario',
      icon: BellRing,
      action: () => onSelectView('alerts'),
    },
    {
      label: 'Estados y PDF',
      icon: Calendar,
      action: () => onSelectView('analytics', 'statements'),
    },
    {
      label: 'Datos y Respaldo',
      icon: Database,
      action: () => {
        onClose();
        onOpenDataModal();
      },
    },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/60 bg-white/85 px-5 pb-6 pt-3 shadow-[0_-12px_40px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl backdrop-saturate-150 sm:rounded-3xl sm:p-6 dark:border-white/15 dark:bg-[#0E1525]/85 dark:shadow-[0_-12px_44px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.12)]"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300/80 sm:hidden dark:bg-slate-600/80" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Más secciones
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100/80 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 space-y-2">
          <button
            type="button"
            onClick={toggleHideAmounts}
            className={`flex h-12 w-full items-center justify-between rounded-2xl border px-4 text-left transition-colors ${
              hideAmounts
                ? 'border-amber-300 bg-amber-50/85 dark:border-amber-800/60 dark:bg-amber-950/35'
                : 'border-slate-200/70 bg-white/70 hover:border-indigo-400 dark:border-white/10 dark:bg-white/5'
            }`}
          >
            <span className="flex items-center gap-3">
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                  hideAmounts
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                    : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300'
                }`}
              >
                {hideAmounts ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </span>
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                {hideAmounts ? 'Mostrar montos' : 'Ocultar montos (Privacidad)'}
              </span>
            </span>
            <span
              className={`font-mono text-[11px] font-semibold ${
                hideAmounts
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-indigo-600 dark:text-indigo-400'
              }`}
            >
              {hideAmounts ? 'Oculto' : 'Visible'}
            </span>
          </button>

          <div className="flex h-12 w-full items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 dark:border-slate-800 dark:bg-[#151F34]">
            <span className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                <Coins className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Moneda principal
              </span>
            </span>
            <div className="flex items-center gap-1 rounded-xl bg-slate-200/80 p-1 dark:bg-[#0E1525]">
              {(['NIO', 'USD'] as CurrencyCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeCurrency(code)}
                  className={`h-7 rounded-lg px-2.5 font-mono text-[11px] font-bold transition-colors ${
                    currency === code
                      ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleDark}
            className="flex h-12 w-full items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 text-left transition-colors hover:border-indigo-400 dark:border-slate-800 dark:bg-[#151F34]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                {darkMode ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </span>
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                {darkMode ? 'Cambiar a Modo Claro' : 'Activar Modo Oscuro'}
              </span>
            </span>
            <span className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
              {darkMode ? 'Claro' : 'Oscuro'}
            </span>
          </button>

          {pinEnabled && onLockNow && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLockNow();
              }}
              className="flex h-12 w-full items-center justify-between rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 text-left transition-colors hover:border-amber-400 dark:border-amber-900/50 dark:bg-amber-950/25"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                  <Lock className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Bloquear app con PIN ahora
                </span>
              </span>
              <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                Bloquear
              </span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  item.action();
                  onClose();
                }}
                className="flex min-h-[52px] items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3 text-left transition-colors hover:border-indigo-500 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-[#151F34] dark:hover:border-indigo-500"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4">
          <PWAInstallButton variant="card" />
        </div>

        <div className="mt-4 border-t border-slate-200/70 pt-3 text-center text-[11px] text-slate-400 dark:border-slate-800/80 dark:text-slate-500">
          Kaudal · Creada por{' '}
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
  );
};
