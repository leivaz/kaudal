import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  BarChart3,
  Bell,
  ChevronDown,
  Coins,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { ActiveView, CurrencyCode } from '../types/finance';
import { usePrivacy } from '../context/PrivacyContext';
import { CURRENCY_META } from '../utils/financeMath';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeView: ActiveView;
  currency: CurrencyCode;
  alertCount: number;
  darkMode: boolean;
  pinEnabled?: boolean;
  onToggleDark: () => void;
  onChangeCurrency: (c: CurrencyCode) => void;
  onOpenNewTransaction: () => void;
  onOpenNewLoan: () => void;
  onOpenAlerts: () => void;
  onOpenSecurityModal?: () => void;
  onOpenExchangeRates?: () => void;
  onOpenGlobalSearch?: () => void;
  onLockNow?: () => void;
}

const VIEW_TITLES: Record<ActiveView, string> = {
  dashboard: 'Inicio',
  accounts: 'Cuentas',
  loans: 'Préstamos',
  subscriptions: 'Suscripciones',
  transactions: 'Movimientos',
  analytics: 'Reportes',
  alerts: 'Alertas',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  currency,
  alertCount,
  darkMode,
  pinEnabled = false,
  onToggleDark,
  onChangeCurrency,
  onOpenNewTransaction,
  onOpenNewLoan,
  onOpenAlerts,
  onOpenSecurityModal,
  onOpenExchangeRates,
  onOpenGlobalSearch,
  onLockNow,
}) => {
  const { hideAmounts, toggleHideAmounts } = usePrivacy();
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!settingsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setSettingsMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [settingsMenuOpen]);

  return (
    <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-white/60 bg-white/75 px-3 shadow-[0_1px_12px_rgba(15,23,42,0.04)] backdrop-blur-2xl backdrop-saturate-150 sm:h-16 sm:gap-3 sm:px-8 dark:border-white/10 dark:bg-[#0B1120]/70 dark:shadow-[0_1px_16px_rgba(0,0,0,0.35)]">
      <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-600 text-white shadow-sm shadow-indigo-600/25 lg:hidden">
          <BarChart3 className="h-5 w-5" />
        </span>
        <h1 className="truncate font-display text-base font-bold tracking-tight text-slate-900 sm:text-xl dark:text-white">
          {VIEW_TITLES[activeView]}
        </h1>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {onOpenGlobalSearch && (
          <button
            type="button"
            onClick={onOpenGlobalSearch}
            aria-label="Buscar en Kaudal"
            title="Buscador global (Ctrl+K)"
            className="flex h-10 w-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 text-xs font-semibold text-slate-600 transition-colors hover:border-indigo-300 hover:text-indigo-700 whitespace-nowrap shrink-0 md:w-auto md:px-3 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white"
          >
            <Search className="h-4 w-4" />
            <span className="hidden md:inline">Buscar</span>
          </button>
        )}

        <div className="hidden md:block lg:hidden">
          <PWAInstallButton variant="topbar" />
        </div>

        <button
          type="button"
          onClick={toggleHideAmounts}
          aria-label="Modo privacidad"
          title={hideAmounts ? 'Mostrar montos' : 'Ocultar montos (Privacidad)'}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
            hideAmounts
              ? 'border-amber-300 bg-amber-50/90 text-amber-700 hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-300'
              : 'border-slate-200/80 bg-white/70 text-slate-600 hover:border-indigo-300 hover:text-indigo-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white'
          }`}
        >
          {hideAmounts ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenAlerts}
          aria-label="Ver alertas"
          className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 transition-colors hover:border-indigo-300 hover:text-indigo-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white"
        >
          <Bell className="h-4 w-4" />
          {alertCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white">
              {alertCount}
            </span>
          )}
        </button>

        {/* Grouped Utility Controls Menu (tablet only; mobile uses Más sheet, desktop uses Sidebar) */}
        <div ref={menuRef} className="relative hidden sm:block lg:hidden">
          <button
            type="button"
            onClick={() => setSettingsMenuOpen((prev) => !prev)}
            aria-expanded={settingsMenuOpen}
            aria-label="Preferencias y seguridad"
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              settingsMenuOpen
                ? 'border-indigo-400 bg-indigo-50/90 text-indigo-700 dark:border-indigo-500/60 dark:bg-indigo-950/60 dark:text-indigo-200'
                : 'border-slate-200/80 bg-white/70 text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span className="font-mono">{currency}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                settingsMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {settingsMenuOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-white/70 bg-white/90 p-2 shadow-[0_16px_40px_rgba(15,23,42,0.16)] backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-[#0E1525]/92 dark:shadow-[0_16px_44px_rgba(0,0,0,0.6)]">
              <div className="mb-1.5 flex items-center justify-between rounded-xl bg-slate-100/80 px-3 py-2 dark:bg-[#151F34]/80">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Coins className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Moneda</span>
                </span>
                <div className="flex items-center gap-1 rounded-lg bg-white/90 p-0.5 dark:bg-[#0B1120]">
                  {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onChangeCurrency(code)}
                      className={`h-7 rounded-md px-2 font-mono text-[11px] font-bold transition-colors ${
                        currency === code
                          ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>

              {onOpenExchangeRates && (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    onOpenExchangeRates();
                  }}
                  className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <ArrowRightLeft className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Tasas de cambio</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onToggleDark();
                  setSettingsMenuOpen(false);
                }}
                className="flex h-10 w-full items-center justify-between rounded-xl px-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <span className="inline-flex items-center gap-2.5">
                  {darkMode ? (
                    <Sun className="h-4 w-4 text-amber-400" />
                  ) : (
                    <Moon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                  <span>{darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}</span>
                </span>
              </button>

              {onOpenSecurityModal && (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    onOpenSecurityModal();
                  }}
                  className="flex h-10 w-full items-center justify-between rounded-xl px-3 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-indigo-50/70 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <ShieldCheck
                      className={`h-4 w-4 ${
                        pinEnabled
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-indigo-600 dark:text-indigo-400'
                      }`}
                    />
                    <span>PIN y seguridad</span>
                  </span>
                  {pinEnabled && (
                    <span className="font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      Activo
                    </span>
                  )}
                </button>
              )}

              {pinEnabled && onLockNow && (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    onLockNow();
                  }}
                  className="mt-1 flex h-10 w-full items-center gap-2.5 rounded-xl border-t border-slate-200/70 px-3 pt-1 text-left text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-50/80 dark:border-white/10 dark:text-amber-300 dark:hover:bg-amber-950/40"
                >
                  <Lock className="h-4 w-4" />
                  <span>Bloquear aplicación ahora</span>
                </button>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenNewTransaction}
          className="hidden h-10 items-center gap-1.5 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-600 px-4 text-xs font-bold text-white shadow-[0_6px_18px_rgba(99,102,241,0.38)] ring-1 ring-white/20 transition-all hover:from-indigo-400 hover:to-indigo-600 active:scale-95 whitespace-nowrap shrink-0 sm:inline-flex"
        >
          <Plus className="h-4 w-4" />
          <span>Nuevo movimiento</span>
        </button>

        <button
          type="button"
          onClick={onOpenNewLoan}
          className="hidden h-10 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 whitespace-nowrap shrink-0 sm:inline-flex dark:border-white/15 dark:bg-white/8 dark:text-slate-100 dark:hover:border-indigo-500"
        >
          <Landmark className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>Préstamo</span>
        </button>
      </div>
    </header>
  );
};
