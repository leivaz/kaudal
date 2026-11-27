import React, { useEffect, useState } from 'react';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  FileText,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  Send,
  ShieldCheck,
  ShieldOff,
  X,
} from 'lucide-react';
import { SecuritySettings, WeeklyReportSettings } from '../types/finance';
import {
  disableBiometric,
  enrollBiometric,
  getBiometricEnvironment,
  hasBiometricEnrolled,
  isBiometricSupported,
  verifyBiometric,
} from '../utils/biometricAuth';
import { hashSecurityPin, verifySecurityPin } from '../utils/securityPin';

interface SecurityAndReportsModalProps {
  userId: string;
  userEmail?: string | null;
  securitySettings: SecuritySettings;
  weeklyReportSettings: WeeklyReportSettings;
  initialTab?: 'pin' | 'report';
  onSaveSecuritySettings: (next: SecuritySettings) => Promise<void>;
  onSaveWeeklyReportSettings: (next: WeeklyReportSettings) => Promise<void>;
  onLockNow: () => void;
  onOpenWeeklyReportNow: () => void;
  onTestWeeklyNotification: () => Promise<boolean>;
  onClose: () => void;
}

export const SecurityAndReportsModal: React.FC<SecurityAndReportsModalProps> = ({
  userId,
  userEmail,
  securitySettings,
  weeklyReportSettings,
  initialTab = 'pin',
  onSaveSecuritySettings,
  onSaveWeeklyReportSettings,
  onLockNow,
  onOpenWeeklyReportNow,
  onTestWeeklyNotification,
  onClose,
}) => {
  const [tab, setTab] = useState<'pin' | 'report'>(initialTab);

  // PIN form state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [inactivityMinutes, setInactivityMinutes] = useState<number>(
    securitySettings.inactivityMinutes || 15
  );
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSavedMsg, setPinSavedMsg] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  // Biometric (WebAuthn) device-local state
  const [bioEnv] = useState(() => getBiometricEnvironment());
  const [bioSupported, setBioSupported] = useState(false);
  const [bioEnrolled, setBioEnrolled] = useState(() =>
    hasBiometricEnrolled(userId)
  );
  const [bioBusy, setBioBusy] = useState(false);
  const [bioError, setBioError] = useState<string | null>(null);
  const [bioMsg, setBioMsg] = useState<string | null>(null);

  const checkBiometricSupport = async () => {
    const ok = await isBiometricSupported();
    setBioSupported(ok);
  };

  useEffect(() => {
    let active = true;
    void isBiometricSupported().then((ok) => {
      if (active) setBioSupported(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  // Weekly report form state
  const [reportEnabled, setReportEnabled] = useState(
    weeklyReportSettings.enabled
  );
  const [browserNotifications, setBrowserNotifications] = useState(
    weeklyReportSettings.browserNotifications
  );
  const [autoOpenOnMonday, setAutoOpenOnMonday] = useState(
    weeklyReportSettings.autoOpenOnMonday
  );
  const [recipientEmail, setRecipientEmail] = useState(
    weeklyReportSettings.recipientEmail || userEmail || ''
  );
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [savingReport, setSavingReport] = useState(false);

  const hasExistingPin = Boolean(
    securitySettings.pinEnabled && securitySettings.pinHash
  );

  const handleEnableBiometric = async () => {
    setBioError(null);
    setBioMsg(null);
    setBioBusy(true);
    try {
      const res = await enrollBiometric(
        userId,
        userEmail || 'Usuario Kaudal'
      );
      if (res.ok) {
        setBioEnrolled(true);
        setBioMsg('Biometría activada correctamente en este dispositivo.');
      } else {
        setBioError(res.error ?? 'No se pudo activar la biometría.');
      }
    } finally {
      setBioBusy(false);
    }
  };

  const handleTestBiometric = async () => {
    setBioError(null);
    setBioMsg(null);
    setBioBusy(true);
    try {
      const res = await verifyBiometric(userId);
      if (res.ok) {
        setBioMsg('Verificación biométrica exitosa.');
      } else {
        setBioError(res.error ?? 'No se pudo verificar la biometría.');
      }
    } finally {
      setBioBusy(false);
    }
  };

  const handleDisableBiometric = () => {
    disableBiometric(userId);
    setBioEnrolled(false);
    setBioError(null);
    setBioMsg('Desbloqueo biométrico desactivado en este dispositivo.');
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setPinSavedMsg(null);

    const cleanNew = newPin.replace(/\D/g, '');
    const cleanConfirm = confirmPin.replace(/\D/g, '');

    if (hasExistingPin) {
      if (!currentPin.trim()) {
        setPinError('Ingresa tu PIN actual para cambiarlo.');
        return;
      }
      const ok = await verifySecurityPin(
        currentPin,
        userId,
        securitySettings.pinHash
      );
      if (!ok) {
        setPinError('El PIN actual no coincide.');
        return;
      }
    }

    // Allow updating just the inactivity timeout if no new PIN was entered and PIN already exists
    if (hasExistingPin && cleanNew.length === 0 && cleanConfirm.length === 0) {
      setSavingPin(true);
      try {
        await onSaveSecuritySettings({
          pinEnabled: true,
          pinHash: securitySettings.pinHash,
          inactivityMinutes,
        });
        setCurrentPin('');
        setPinSavedMsg(
          `Tiempo de bloqueo actualizado a ${inactivityMinutes} min.`
        );
      } finally {
        setSavingPin(false);
      }
      return;
    }

    if (cleanNew.length !== 4) {
      setPinError('El PIN debe tener exactamente 4 dígitos.');
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setPinError('Los dos PIN no coinciden.');
      return;
    }

    setSavingPin(true);
    try {
      const pinHash = await hashSecurityPin(cleanNew, userId);
      await onSaveSecuritySettings({
        pinEnabled: true,
        pinHash,
        inactivityMinutes,
      });
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinSavedMsg(
        `PIN activado. Se solicitará tras ${inactivityMinutes} min de inactividad.`
      );
    } finally {
      setSavingPin(false);
    }
  };

  const handleDisablePin = async () => {
    setPinError(null);
    setPinSavedMsg(null);
    if (hasExistingPin) {
      if (!currentPin.trim()) {
        setPinError('Ingresa tu PIN actual para desactivarlo.');
        return;
      }
      const ok = await verifySecurityPin(
        currentPin,
        userId,
        securitySettings.pinHash
      );
      if (!ok) {
        setPinError('El PIN actual no coincide.');
        return;
      }
    }

    setSavingPin(true);
    try {
      await onSaveSecuritySettings({
        pinEnabled: false,
        inactivityMinutes,
      });
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinSavedMsg('PIN de seguridad desactivado.');
    } finally {
      setSavingPin(false);
    }
  };

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      setBrowserNotifications(true);
      setReportMsg('Notificaciones activadas en este dispositivo.');
    } else if (perm === 'denied') {
      setReportMsg(
        'El navegador tiene bloqueadas las notificaciones para este sitio.'
      );
    }
  };

  const handleSaveReportSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingReport(true);
    setReportMsg(null);
    try {
      await onSaveWeeklyReportSettings({
        enabled: reportEnabled,
        browserNotifications,
        autoOpenOnMonday,
        ...(weeklyReportSettings.lastDeliveredWeekKey
          ? { lastDeliveredWeekKey: weeklyReportSettings.lastDeliveredWeekKey }
          : {}),
        ...(recipientEmail.trim()
          ? { recipientEmail: recipientEmail.trim().slice(0, 120) }
          : {}),
      });
      setReportMsg('Configuración del reporte semanal guardada.');
    } finally {
      setSavingReport(false);
    }
  };

  const handleTestNotification = async () => {
    setReportMsg(null);
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
    }
    const sent = await onTestWeeklyNotification();
    setReportMsg(
      sent
        ? 'Notificación de prueba enviada.'
        : 'Activa el permiso de notificaciones en tu navegador para recibir avisos cada lunes.'
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[3px] sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl dark:bg-[#0E1525]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Seguridad y Reporte Semanal
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                PIN de acceso y resumen automático de los lunes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#151F34] dark:text-slate-300"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="border-b border-slate-100 px-6 py-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-[#151F34]">
            <button
              type="button"
              onClick={() => setTab('pin')}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'pin'
                  ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>PIN de seguridad</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('report')}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'report'
                  ? 'bg-indigo-600 text-white shadow-sm dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Reporte de los lunes</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'pin' ? (
            <form onSubmit={handleSavePin} className="space-y-4">
              {/* Status banner */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      hasExistingPin
                        ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
                        : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {hasExistingPin ? (
                      <ShieldCheck className="h-5 w-5" />
                    ) : (
                      <ShieldOff className="h-5 w-5" />
                    )}
                  </span>
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {hasExistingPin
                        ? 'PIN de seguridad activo'
                        : 'PIN de seguridad desactivado'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {hasExistingPin
                        ? `Bloqueo automático tras ${securitySettings.inactivityMinutes} min sin actividad`
                        : 'Crea un PIN de 4 dígitos para proteger el acceso'}
                    </div>
                  </div>
                </div>

                {hasExistingPin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLockNow();
                    }}
                    className="h-10 shrink-0 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                  >
                    Bloquear ya
                  </button>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tiempo de inactividad antes de pedir PIN
                </label>
                <select
                  value={inactivityMinutes}
                  onChange={(e) => setInactivityMinutes(Number(e.target.value))}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 text-sm font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                >
                  <option value={1}>1 minuto de inactividad</option>
                  <option value={5}>5 minutos de inactividad</option>
                  <option value={10}>10 minutos de inactividad</option>
                  <option value={15}>15 minutos de inactividad (recomendado)</option>
                  <option value={30}>30 minutos de inactividad</option>
                  <option value={60}>60 minutos de inactividad</option>
                </select>
              </div>

              {hasExistingPin && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    PIN actual (requerido para cambiar o desactivar)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d*"
                    value={currentPin}
                    onChange={(e) =>
                      setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="••••"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base tracking-[0.4em] text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {hasExistingPin ? 'Nuevo PIN (4 dígitos)' : 'PIN de 4 dígitos'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d*"
                    value={newPin}
                    onChange={(e) =>
                      setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="Ej. 2580"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base tracking-[0.4em] text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Confirmar PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d*"
                    value={confirmPin}
                    onChange={(e) =>
                      setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="Repite el PIN"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-4 font-mono text-base tracking-[0.4em] text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                  />
                </div>
              </div>

              {pinError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                  {pinError}
                </div>
              )}

              {pinSavedMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{pinSavedMsg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={savingPin}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>
                    {savingPin
                      ? 'Guardando...'
                      : hasExistingPin
                      ? 'Guardar cambios de PIN'
                      : 'Activar PIN de seguridad'}
                  </span>
                </button>

                {hasExistingPin && (
                  <button
                    type="button"
                    disabled={savingPin}
                    onClick={handleDisablePin}
                    className="inline-flex h-11 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
                  >
                    Desactivar PIN
                  </button>
                )}
              </div>

              {/* Huella o Face ID (WebAuthn local por dispositivo) */}
              <div className="mt-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#151F34]">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        bioEnrolled
                          ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
                          : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                      }`}
                    >
                      <Fingerprint className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Desbloqueo con Huella o Face ID
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {bioEnv.isInAppWebView
                          ? 'Estás en un navegador interno (WhatsApp, Gmail, etc.). Abre Kaudal directamente en Chrome o Safari para usar huella.'
                          : bioEnv.isEmbeddedIframe
                          ? 'La vista previa embebida bloquea la biometría. Abre el enlace público de la app directamente en Chrome o como app instalada (PWA).'
                          : !bioSupported
                          ? 'No se detectó lector biométrico activo. Verifica tener huella/bloqueo configurado en Ajustes del teléfono y abre en Chrome, Edge o Safari.'
                          : !hasExistingPin
                          ? 'Activa primero un PIN de 4 dígitos arriba como respaldo para habilitar biometría en este dispositivo.'
                          : bioEnrolled
                          ? 'Activo en este teléfono/navegador. Podrás desbloquear Kaudal con 1 toque.'
                          : 'Vincula la huella o biometría de este dispositivo para entrar rápido sin escribir tu PIN.'}
                      </p>
                      {bioSupported &&
                        !bioEnv.isInAppWebView &&
                        !bioEnv.isEmbeddedIframe && (
                          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                            En Android el navegador usa{' '}
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              Huella digital
                            </span>{' '}
                            (o PIN del teléfono), ya que Android restringe el
                            desbloqueo facial 2D por cámara para apps web.
                          </p>
                        )}
                    </div>
                  </div>
                </div>

                {bioError && (
                  <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                    {bioError}
                  </div>
                )}

                {bioMsg && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{bioMsg}</span>
                  </div>
                )}

                {!bioSupported && !bioEnv.isInAppWebView && !bioEnv.isEmbeddedIframe && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => void checkBiometricSupport()}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-200"
                    >
                      <Fingerprint className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Volver a comprobar</span>
                    </button>
                  </div>
                )}

                {bioSupported &&
                  !bioEnv.isInAppWebView &&
                  !bioEnv.isEmbeddedIframe &&
                  hasExistingPin && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {bioEnrolled ? (
                        <>
                          <button
                            type="button"
                            disabled={bioBusy}
                            onClick={handleTestBiometric}
                            className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                          >
                            <Fingerprint className="h-4 w-4" />
                            <span>
                              {bioBusy
                                ? 'Verificando...'
                                : 'Probar huella / biometría'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={bioBusy}
                            onClick={handleDisableBiometric}
                            className="inline-flex h-11 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
                          >
                            <span>Desactivar</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={bioBusy}
                          onClick={handleEnableBiometric}
                          className="inline-flex h-11 items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                        >
                          <Fingerprint className="h-4 w-4" />
                          <span>
                            {bioBusy
                              ? 'Verificando dispositivo...'
                              : 'Activar Huella / Face ID'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveReportSettings} className="space-y-4">
              <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-4 text-xs text-slate-700 dark:border-indigo-900/40 dark:bg-indigo-950/25 dark:text-slate-300">
                Cada lunes la app prepara automáticamente el resumen cerrado de
                la semana (saldos, patrimonio neto, ingresos, gastos y
                movimientos) y te avisa para verlo, descargarlo en PDF/CSV o
                enviarlo desde tu propio correo.
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Reporte semanal automático cada lunes
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Prepara y registra el resumen de cuentas y movimientos semanal
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={reportEnabled}
                  onChange={(e) => setReportEnabled(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 accent-indigo-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-[#151F34]">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Abrir resumen automáticamente el lunes
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Muestra el reporte semanal al entrar el lunes (una vez por semana)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoOpenOnMonday}
                  onChange={(e) => setAutoOpenOnMonday(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 accent-indigo-600"
                />
              </label>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-[#151F34]">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Notificación en este navegador / PWA
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Estado del permiso:{' '}
                      {notifPermission === 'granted'
                        ? 'Permitido'
                        : notifPermission === 'denied'
                        ? 'Bloqueado en navegador'
                        : notifPermission === 'unsupported'
                        ? 'No compatible'
                        : 'Pendiente de activar'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={browserNotifications}
                    onChange={(e) => setBrowserNotifications(e.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 accent-indigo-600"
                  />
                </label>

                <div className="mt-3 flex flex-wrap gap-2">
                  {notifPermission !== 'granted' &&
                    notifPermission !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={handleRequestNotifications}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900/50 dark:bg-indigo-950/50 dark:text-indigo-300"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        <span>Permitir notificaciones</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={handleTestNotification}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#0E1525] dark:text-slate-200"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Probar notificación</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Mail className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Correo destinatario para envío rápido</span>
                </label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="tucorreo@ejemplo.com"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none dark:border-slate-700 dark:bg-[#151F34] dark:text-white"
                />
              </div>

              {reportMsg && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{reportMsg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={savingReport}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                >
                  <span>
                    {savingReport ? 'Guardando...' : 'Guardar preferencias'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenWeeklyReportNow();
                  }}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-[#151F34] dark:text-slate-200"
                >
                  <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Ver reporte ahora</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
