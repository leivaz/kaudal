import React, { useCallback, useEffect, useState } from 'react';
import {
  Delete,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  getBiometricEnvironment,
  hasBiometricEnrolled,
  isBiometricSupported,
  verifyBiometric,
} from '../utils/biometricAuth';

interface PinLockScreenProps {
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  inactivityMinutes: number;
  onVerifyPin: (pin: string) => Promise<boolean>;
  onBiometricUnlock?: () => void;
  onForgotPin: () => Promise<void>;
  onSignOut?: () => void;
}

const PIN_LENGTH = 4;
const MAX_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 30;

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  userId,
  userEmail,
  userName,
  inactivityMinutes,
  onVerifyPin,
  onBiometricUnlock,
  onForgotPin,
  onSignOut,
}) => {
  const [digits, setDigits] = useState('');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [resetting, setResetting] = useState(false);
  const [bioEnv] = useState(() => getBiometricEnvironment());
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioChecking, setBioChecking] = useState(false);

  const bioEnrolledForUser = Boolean(
    userId && hasBiometricEnrolled(userId) && onBiometricUnlock
  );

  useEffect(() => {
    let active = true;
    if (!bioEnrolledForUser || bioEnv.isInAppWebView || bioEnv.isEmbeddedIframe) {
      setBioAvailable(false);
      return;
    }
    void isBiometricSupported().then((ok) => {
      if (active) setBioAvailable(ok);
    });
    return () => {
      active = false;
    };
  }, [bioEnrolledForUser, bioEnv.isEmbeddedIframe, bioEnv.isInAppWebView]);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  const submitPin = useCallback(
    async (candidate: string) => {
      if (candidate.length !== PIN_LENGTH || checking || cooldownLeft > 0) {
        return;
      }
      setChecking(true);
      setErrorMsg(null);
      try {
        const ok = await onVerifyPin(candidate);
        if (!ok) {
          const nextAttempts = attempts + 1;
          setAttempts(nextAttempts);
          setDigits('');
          if (nextAttempts >= MAX_ATTEMPTS) {
            setCooldownLeft(COOLDOWN_SECONDS);
            setAttempts(0);
            setErrorMsg(
              `Demasiados intentos. Espera ${COOLDOWN_SECONDS}s o revalida con Google.`
            );
          } else {
            setErrorMsg(
              `PIN incorrecto. Intento ${nextAttempts} de ${MAX_ATTEMPTS}.`
            );
          }
        }
      } finally {
        setChecking(false);
      }
    },
    [attempts, checking, cooldownLeft, onVerifyPin]
  );

  const handleDigit = useCallback(
    (d: string) => {
      if (checking || cooldownLeft > 0) return;
      setErrorMsg(null);
      setDigits((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = prev + d;
        if (next.length === PIN_LENGTH) {
          void submitPin(next);
        }
        return next;
      });
    },
    [checking, cooldownLeft, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (checking || cooldownLeft > 0) return;
    setErrorMsg(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [checking, cooldownLeft]);

  const handleClear = useCallback(() => {
    if (checking || cooldownLeft > 0) return;
    setErrorMsg(null);
    setDigits('');
  }, [checking, cooldownLeft]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDigit, handleBackspace, handleClear]);

  const handleReset = async () => {
    setResetting(true);
    setErrorMsg(null);
    try {
      await onForgotPin();
    } catch {
      setErrorMsg(
        'No se pudo validar tu cuenta de Google. Intenta nuevamente.'
      );
    } finally {
      setResetting(false);
    }
  };

  const handleBiometricUnlock = async () => {
    if (!userId || !onBiometricUnlock || bioChecking) return;
    setBioChecking(true);
    setErrorMsg(null);
    try {
      const res = await verifyBiometric(userId);
      if (res.ok) {
        onBiometricUnlock();
      } else {
        setErrorMsg(res.error ?? 'No se pudo validar tu biometría.');
      }
    } finally {
      setBioChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex min-h-screen items-center justify-center overflow-y-auto bg-[#F4F6FB] p-4 dark:bg-[#070B14]">
      <div className="pointer-events-none absolute -top-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-indigo-500/15 blur-3xl" />

      <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl shadow-slate-900/10 dark:border-slate-800/80 dark:bg-[#0E1525]">
        <div className="bg-gradient-to-br from-[#0B1021] via-[#131D3B] to-[#1E1B4B] px-6 py-6 text-center text-white">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-200 ring-1 ring-white/15">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-xl font-bold tracking-tight">
            Sesión protegida con PIN
          </h1>
          <p className="mt-1 text-xs text-slate-300">
            {userName || userEmail || 'Kaudal'} · Bloqueo tras{' '}
            {inactivityMinutes} min de inactividad
          </p>

          {/* 4-digit PIN dots */}
          <div
            className="mt-6 flex items-center justify-center gap-4"
            aria-label={`PIN ingresado: ${digits.length} de ${PIN_LENGTH} dígitos`}
          >
            {Array.from({ length: PIN_LENGTH }).map((_, idx) => {
              const filled = idx < digits.length;
              return (
                <div
                  key={idx}
                  className={`flex h-11 w-11 items-center justify-center rounded-2xl border transition-all duration-150 ${
                    filled
                      ? 'scale-105 border-indigo-400 bg-indigo-500/30 shadow-sm shadow-indigo-500/20'
                      : 'border-white/15 bg-white/5'
                  }`}
                >
                  <span
                    className={`h-3 w-3 rounded-full transition-all duration-150 ${
                      filled ? 'bg-white' : 'bg-white/20'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-200"
            >
              {errorMsg}
            </div>
          )}

          {cooldownLeft > 0 && (
            <div className="mt-2 font-mono text-xs font-semibold tabular-nums text-amber-300">
              Reintentar en {cooldownLeft}s
            </div>
          )}
        </div>

        {/* Numeric Keypad */}
        <div className="p-5">
          <div className="grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
              <button
                key={num}
                type="button"
                disabled={checking || cooldownLeft > 0}
                onClick={() => handleDigit(num)}
                className="flex h-15 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50/70 font-display text-2xl font-bold text-slate-900 transition-transform active:scale-95 hover:border-indigo-400 hover:bg-indigo-50/50 disabled:opacity-40 dark:border-slate-800 dark:bg-[#151F34] dark:text-white dark:hover:border-indigo-500"
              >
                {num}
              </button>
            ))}

            <button
              type="button"
              disabled={checking || cooldownLeft > 0 || digits.length === 0}
              onClick={handleClear}
              className="flex h-15 items-center justify-center gap-1 rounded-2xl border border-slate-200/80 bg-white text-xs font-semibold text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-800 disabled:opacity-40 dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-400 dark:hover:text-slate-200"
              aria-label="Limpiar PIN"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Limpiar</span>
            </button>

            <button
              type="button"
              disabled={checking || cooldownLeft > 0}
              onClick={() => handleDigit('0')}
              className="flex h-15 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50/70 font-display text-2xl font-bold text-slate-900 transition-transform active:scale-95 hover:border-indigo-400 hover:bg-indigo-50/50 disabled:opacity-40 dark:border-slate-800 dark:bg-[#151F34] dark:text-white dark:hover:border-indigo-500"
            >
              0
            </button>

            <button
              type="button"
              disabled={checking || cooldownLeft > 0 || digits.length === 0}
              onClick={handleBackspace}
              className="flex h-15 items-center justify-center rounded-2xl border border-slate-200/80 bg-white text-slate-600 transition-colors hover:border-rose-300 hover:text-rose-600 disabled:opacity-40 dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-300 dark:hover:text-rose-400"
              aria-label="Borrar último dígito"
            >
              <Delete className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            {bioAvailable ? (
              <button
                type="button"
                disabled={bioChecking}
                onClick={handleBiometricUnlock}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
              >
                <Fingerprint className="h-4 w-4" />
                <span>
                  {bioChecking
                    ? 'Verificando biometría...'
                    : 'Desbloquear con Huella / Face ID'}
                </span>
              </button>
            ) : bioEnrolledForUser && (bioEnv.isEmbeddedIframe || bioEnv.isInAppWebView) ? (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-center text-[11px] font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                La biometría está bloqueada en esta vista embebida o navegador interno. Usa tu PIN o abre Kaudal directamente en Chrome / Safari.
              </div>
            ) : null}

            <button
              type="button"
              disabled={resetting}
              onClick={handleReset}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-400 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200 dark:hover:border-indigo-500"
            >
              {resetting ? (
                <span>Validando cuenta...</span>
              ) : (
                <>
                  <KeyRound className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>¿Olvidaste tu PIN? Revalidar con Google</span>
                </>
              )}
            </button>

            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Cerrar sesión</span>
              </button>
            )}
          </div>

          <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Tus saldos permanecen ocultos hasta desbloquear</span>
          </div>
          <div className="mt-2 text-center text-[10px] text-slate-400 dark:text-slate-500">
            Kaudal · Creada por{' '}
            <a
              href="https://nexowear.net"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-slate-500 transition-colors hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              Nexowear.net
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
