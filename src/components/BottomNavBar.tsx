import React from 'react';
import {
  ArrowLeftRight,
  Home,
  LayoutGrid,
  Plus,
  Wallet,
} from 'lucide-react';
import { ActiveView } from '../types/finance';

interface BottomNavBarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  onOpenQuickAdd: () => void;
  onOpenMore: () => void;
}

export const BottomNavBar: React.FC<BottomNavBarProps> = ({
  activeView,
  onSelectView,
  onOpenQuickAdd,
  onOpenMore,
}) => {
  const isMoreActive =
    activeView === 'loans' ||
    activeView === 'subscriptions' ||
    activeView === 'analytics' ||
    activeView === 'alerts';

  return (
    <nav
      aria-label="Navegación móvil"
      className="no-print pointer-events-none fixed bottom-0 left-0 right-0 z-40 px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-1 lg:hidden"
    >
      <div className="pointer-events-auto relative mx-auto grid min-h-[66px] max-w-md grid-cols-5 items-center rounded-[26px] border border-white/60 bg-white/60 px-2 shadow-[0_12px_36px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-[#0B1120]/55 dark:shadow-[0_14px_40px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.14)]">
        <button
          type="button"
          onClick={() => onSelectView('dashboard')}
          className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-all ${
            activeView === 'dashboard'
              ? 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300/80 dark:hover:text-white'
          }`}
        >
          <Home className="h-5 w-5" />
          <span>Inicio</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView('transactions')}
          className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-all ${
            activeView === 'transactions'
              ? 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300/80 dark:hover:text-white'
          }`}
        >
          <ArrowLeftRight className="h-5 w-5" />
          <span>Flujo</span>
        </button>

        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onOpenQuickAdd}
            aria-label="Registrar movimiento o préstamo"
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-600 text-white shadow-[0_8px_22px_rgba(99,102,241,0.48)] ring-1 ring-white/35 transition-transform active:scale-95 hover:from-indigo-400 hover:to-indigo-600"
          >
            <Plus className="h-6 w-6" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectView('accounts')}
          className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-all ${
            activeView === 'accounts'
              ? 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300/80 dark:hover:text-white'
          }`}
        >
          <Wallet className="h-5 w-5" />
          <span>Cuentas</span>
        </button>

        <button
          type="button"
          onClick={onOpenMore}
          className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-all ${
            isMoreActive
              ? 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300/80 dark:hover:text-white'
          }`}
        >
          <LayoutGrid className="h-5 w-5" />
          <span>Más</span>
        </button>
      </div>
    </nav>
  );
};
