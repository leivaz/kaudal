import React from 'react';
import {
  ArrowLeftRight,
  ArrowRightLeft,
  BarChart3,
  BellRing,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  FileText,
  Home,
  Landmark,
  Lock,
  LogOut,
  Moon,
  Repeat,
  ShieldCheck,
  Sun,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { ActiveView } from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  alertCount: number;
  criticalCount: number;
  darkMode: boolean;
  pinEnabled?: boolean;
  onToggleDark: () => void;
  onOpenDataModal: () => void;
  onOpenSecurityModal?: (tab?: 'pin' | 'report') => void;
  onOpenWeeklyReport?: () => void;
  onOpenExchangeRates?: () => void;
  onOpenRecurringModal?: (tab?: 'templates' | 'recurring') => void;
  onLockNow?: () => void;
  userEmail?: string | null;
  userName?: string | null;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: ActiveView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Inicio', icon: Home },
  { id: 'transactions', label: 'Movimientos', icon: ArrowLeftRight },
  { id: 'accounts', label: 'Cuentas', icon: Wallet },
  { id: 'loans', label: 'Préstamos', icon: Landmark },
  { id: 'subscriptions', label: 'Suscripciones', icon: CreditCard },
  { id: 'analytics', label: 'Reportes', icon: BarChart3 },
  { id: 'alerts', label: 'Alertas', icon: BellRing },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  alertCount,
  criticalCount,
  darkMode,
  pinEnabled = false,
  onToggleDark,
  onOpenDataModal,
  onOpenSecurityModal,
  onOpenWeeklyReport,
  onOpenExchangeRates,
  onOpenRecurringModal,
  onLockNow,
  userEmail,
  userName,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}) => {
  const { hideAmounts, toggleHideAmounts } = usePrivacy();

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5 dark:bg-[#0B1120]">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <button
            type="button"
            onClick={() => {
              onSelectView('dashboard');
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20">
              <BarChart3 className="h-5 w-5" />
            </span>
            <span>Kaudal</span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1.5" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                  onCloseMobile();
                }}
                className={`flex h-11 w-full items-center justify-between rounded-xl px-3.5 text-sm font-semibold transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 dark:bg-indigo-500'
                    : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#151F34] dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 truncate">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? 'text-white'
                        : 'text-slate-400 dark:text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'alerts' && alertCount > 0 && (
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      isActive
                        ? 'text-white'
                        : criticalCount > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-1.5 border-t border-slate-100 pt-4 dark:border-slate-800/80">
        {userEmail && (
          <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3 py-2.5 dark:border-slate-800 dark:bg-[#151F34]">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <UserCheck className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                {userName || 'Cuenta sincronizada'}
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {userEmail}
              </div>
            </div>
          </div>
        )}

        <PWAInstallButton variant="sidebar" />

        {onOpenWeeklyReport && (
          <button
            type="button"
            onClick={() => {
              onOpenWeeklyReport();
              onCloseMobile();
            }}
            className="flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#151F34] dark:hover:text-white"
          >
            <FileText className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span>Reporte del lunes</span>
          </button>
        )}

        {onOpenSecurityModal && (
          <button
            type="button"
            onClick={() => {
              onOpenSecurityModal('pin');
              onCloseMobile();
            }}
            className="flex h-11 w-full items-center justify-between rounded-xl px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#151F34] dark:hover:text-white"
          >
            <span className="flex items-center gap-3">
              <ShieldCheck
                className={`h-4 w-4 shrink-0 ${
                  pinEnabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400'
                }`}
              />
              <span>PIN y Reportes</span>
            </span>
            {pinEnabled && (
              <span className="font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                ON
              </span>
            )}
          </button>
        )}

        {onOpenRecurringModal && (
          <button
            type="button"
            onClick={() => {
              onOpenRecurringModal('templates');
              onCloseMobile();
            }}
            className="flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#151F34] dark:hover:text-white"
          >
            <Repeat className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span>Plantillas y Recurrentes</span>
          </button>
        )}

        {onOpenExchangeRates && (
          <button
            type="button"
            onClick={() => {
              onOpenExchangeRates();
              onCloseMobile();
            }}
            className="flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#151F34] dark:hover:text-white"
          >
            <ArrowRightLeft className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span>Tasas de cambio</span>
          </button>
        )}

        {pinEnabled && onLockNow && (
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onLockNow();
            }}
            className="flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#151F34] dark:hover:text-white"
          >
            <Lock className="h-4 w-4 shrink-0 text-amber-500" />
            <span>Bloquear ahora</span>
          </button>
        )}

        <button
          type="button"
          onClick={toggleHideAmounts}
          className="flex h-11 w-full items-center justify-between rounded-xl px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#151F34] dark:hover:text-white"
        >
          <span className="flex items-center gap-3">
            {hideAmounts ? (
              <EyeOff className="h-4 w-4 shrink-0 text-amber-500" />
            ) : (
              <Eye className="h-4 w-4 shrink-0 text-slate-400" />
            )}
            <span>Modo privacidad</span>
          </span>
          {hideAmounts && (
            <span className="font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400">
              ON
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleDark}
          className="flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#151F34] dark:hover:text-white"
        >
          {darkMode ? (
            <>
              <Sun className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Modo Claro</span>
            </>
          ) : (
            <>
              <Moon className="h-4 w-4 shrink-0 text-indigo-600" />
              <span>Modo Oscuro</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenDataModal();
            onCloseMobile();
          }}
          className="flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap dark:text-slate-200 dark:hover:bg-[#151F34] dark:hover:text-white"
        >
          <Database className="h-4 w-4 shrink-0 text-slate-400" />
          <span>Datos y Respaldo</span>
        </button>

        {userEmail && (
          <button
            type="button"
            onClick={onSignOut}
            className="flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50 whitespace-nowrap dark:text-rose-400 dark:hover:bg-rose-950/30"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Cerrar Sesión</span>
          </button>
        )}

        <div className="pt-2 text-center text-[11px] text-slate-400 dark:text-slate-500">
          Creada por{' '}
          <a
            href="https://nexowear.net"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-slate-600 transition-colors hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400"
          >
            Nexowear.net
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-200/80 lg:block dark:border-slate-800/80">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-68 max-w-[85vw] border-r border-slate-200 shadow-xl dark:border-slate-800">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
};
