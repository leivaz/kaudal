import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { PrivacyProvider } from './context/PrivacyContext.tsx';
import './index.css';

declare global {
  interface Window {
    __KAUDAL_MOUNTED__?: boolean;
    __kaudalResetAndReload?: () => void;
  }
}

// Clean up one-time cache-buster query param after a recovery reload
try {
  const currentUrl = new URL(window.location.href);
  if (currentUrl.searchParams.has('_r')) {
    currentUrl.searchParams.delete('_r');
    window.history.replaceState({}, '', currentUrl.toString());
  }
} catch {
  // ignore URL cleanup errors
}

// Recover automatically if a dynamic chunk fails to load after a deploy
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    const key = 'kaudal-preload-recover-at';
    const prev = Number(sessionStorage.getItem(key) || '0');
    if (Date.now() - prev > 30000) {
      sessionStorage.setItem(key, String(Date.now()));
      if (typeof window.__kaudalResetAndReload === 'function') {
        window.__kaudalResetAndReload();
      } else {
        window.location.reload();
      }
    }
  } catch {
    window.location.reload();
  }
});

// Register PWA Service Worker safely and check for updates when app returns to foreground
try {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      try {
        const key = 'kaudal-sw-controller-reload-at';
        const prev = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - prev > 30000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // ignore
      }
    });

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        const checkUpdate = () => {
          void registration.update().catch(() => {
            // ignore offline update check failures
          });
        };
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkUpdate();
          }
        });
        window.setInterval(checkUpdate, 60 * 60 * 1000);
      },
      onRegisterError() {
        // ignore SW registration errors in restricted mobile WebViews or private mode
      },
    });
  }
} catch {
  // ignore SW registration setup errors
}

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(
      <ErrorBoundary>
        <PrivacyProvider>
          <App />
        </PrivacyProvider>
      </ErrorBoundary>
    );
    window.__KAUDAL_MOUNTED__ = true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al iniciar la interfaz.';
    rootEl.textContent = `No se pudo iniciar Kaudal: ${msg}`;
  }
}
