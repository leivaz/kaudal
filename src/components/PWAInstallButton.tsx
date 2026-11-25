import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'sidebar' | 'card' | 'banner';
  onDismissBanner?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'topbar',
  onDismissBanner,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isInIframe,
    isDevSandbox,
    publishedUrl,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled && !isDevSandbox) {
    return null;
  }

  const targetUrl = publishedUrl || (typeof window !== 'undefined' ? window.location.origin : '');

  const handleClick = async () => {
    if (isDevSandbox) {
      setShowGuide(true);
      return;
    }
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(true);
      }
    } else {
      setShowGuide(true);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const guideModal = showGuide ? (
    <div
      onClick={() => setShowGuide(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0E1525]"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {isDevSandbox
              ? 'Usa la versión publicada en tu móvil'
              : isIOS
              ? 'Instalar Kaudal en iPhone / iPad'
              : 'Instalar Kaudal en Android / PC'}
          </h3>
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isDevSandbox && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-200">
            <strong>Estás en el enlace de desarrollo (ais-dev).</strong> Ese enlace se pausa automáticamente cuando cierras AI Studio y por eso el móvil se queda esperando al abrirlo.
            <div className="mt-1.5">
              Publica la app con el botón <strong>Share / Deploy</strong> en AI Studio y abre o instala la <strong>URL publicada (ais-pre)</strong>.
            </div>
          </div>
        )}

        {isInIframe && !isDevSandbox && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-200">
            Estás viendo la app dentro de una vista embebida. Ábrela directamente en una pestaña de{' '}
            <strong>{isIOS ? 'Safari' : 'Chrome'}</strong> para poder instalarla.
          </div>
        )}

        {isIOS ? (
          <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              1. Abre el enlace publicado en <strong>Safari</strong> (no dentro de otra app).
            </li>
            <li>
              2. Toca el botón <strong>Compartir</strong> (cuadro con flecha hacia arriba).
            </li>
            <li>
              3. Desliza y selecciona <strong>Agregar a inicio</strong>.
            </li>
          </ol>
        ) : (
          <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              1. Abre el enlace publicado en <strong>Chrome</strong> o <strong>Edge</strong> (no el enlace de desarrollo).
            </li>
            <li>
              2. Toca el menú del navegador (<strong>⋮</strong>) arriba a la derecha.
            </li>
            <li>
              3. Selecciona <strong>Instalar aplicación</strong> o{' '}
              <strong>Agregar a la pantalla principal</strong>.
            </li>
          </ol>
        )}

        {isDevSandbox && targetUrl && (
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-3 text-xs font-bold text-white hover:bg-teal-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Abrir URL publicada</span>
          </a>
        )}

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedUrl ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                <span>Enlace copiado</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>{isDevSandbox ? 'Copiar URL publicada' : 'Copiar enlace'}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="h-10 flex-1 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (variant === 'banner') {
    if (!isInstallable && !isIOS && !isAndroid && !isDevSandbox) {
      return null;
    }
    return (
      <>
        <div
          className={`mb-4 flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 shadow-sm lg:hidden ${
            isDevSandbox
              ? 'border-amber-400/50 bg-amber-50/90 dark:border-amber-700/60 dark:bg-amber-950/35'
              : 'border-teal-500/30 bg-gradient-to-r from-teal-500/10 via-indigo-500/10 to-white dark:border-teal-500/25 dark:from-teal-950/50 dark:via-indigo-950/40 dark:to-[#0E1525]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${
                isDevSandbox ? 'bg-amber-600' : 'bg-[#0D9488]'
              }`}
            >
              {isDevSandbox ? (
                <AlertTriangle className="h-4 w-4" />
              ) : isInstallable ? (
                <Download className="h-4 w-4" />
              ) : (
                <Smartphone className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                {isDevSandbox
                  ? 'Enlace de desarrollo (se pausa)'
                  : 'Instala Kaudal en tu móvil'}
              </div>
              <div className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                {isDevSandbox
                  ? 'Usa el enlace publicado para abrir al instante'
                  : isInstallable
                  ? 'Abre al instante desde tu pantalla de inicio'
                  : 'Acceso directo rápido desde Chrome o Safari'}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleClick()}
              className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[11px] font-bold text-white shadow-sm ${
                isDevSandbox
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-[#0D9488] hover:bg-teal-700'
              }`}
            >
              <span>{isDevSandbox ? 'Solucionar' : isInstallable ? 'Instalar' : 'Cómo'}</span>
            </button>
            {onDismissBanner && (
              <button
                type="button"
                onClick={onDismissBanner}
                aria-label="Ocultar aviso"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        {guideModal}
      </>
    );
  }

  const buttonClasses =
    variant === 'sidebar'
      ? 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[#0D9488] transition-colors hover:bg-teal-50/70 whitespace-nowrap dark:text-teal-400 dark:hover:bg-teal-950/30'
      : variant === 'card'
      ? 'inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-teal-500/35 bg-teal-50/70 px-4 text-xs font-semibold text-[#0D9488] transition-colors hover:border-[#0D9488] hover:bg-teal-100/70 dark:border-teal-800/70 dark:bg-teal-950/35 dark:text-teal-300'
      : 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-teal-600/30 bg-teal-50/60 px-3 text-xs font-semibold text-[#0D9488] hover:border-[#0D9488] whitespace-nowrap shrink-0 dark:border-teal-800 dark:bg-teal-950/30 dark:text-teal-300';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClasses}>
        {isInstallable ? (
          <Download className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
        )}
        <span>
          {isInstallable
            ? 'Instalar App'
            : isIOS
            ? 'Instalar en iOS'
            : 'Instalar en Móvil'}
        </span>
      </button>

      {guideModal}
    </>
  );
};
