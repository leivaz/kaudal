import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __kaudalDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() =>
      typeof window !== 'undefined' ? window.__kaudalDeferredPrompt ?? null : null
    );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);
  const [isDevSandbox, setIsDevSandbox] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState('');

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));
    const host = window.location.hostname || '';
    const devModeUrl = host.startsWith('ais-dev-');
    setIsDevSandbox(devModeUrl);
    setPublishedUrl(
      devModeUrl
        ? window.location.origin.replace('://ais-dev-', '://ais-pre-')
        : window.location.origin
    );
    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    if (window.__kaudalDeferredPrompt) {
      setDeferredPrompt(window.__kaudalDeferredPrompt);
    }

    const syncFromWindow = () => {
      setDeferredPrompt(window.__kaudalDeferredPrompt ?? null);
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvt = e as BeforeInstallPromptEvent;
      window.__kaudalDeferredPrompt = promptEvt;
      setDeferredPrompt(promptEvt);
    };

    const handleAppInstalled = () => {
      window.__kaudalDeferredPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('kaudal:pwa-prompt-ready', syncFromWindow);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('kaudal:pwa-installed', handleAppInstalled);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('kaudal:pwa-prompt-ready', syncFromWindow);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('kaudal:pwa-installed', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    const promptEvt = deferredPrompt ?? window.__kaudalDeferredPrompt ?? null;
    if (!promptEvt) return false;
    await promptEvt.prompt();
    const { outcome } = await promptEvt.userChoice;
    if (outcome === 'accepted') {
      window.__kaudalDeferredPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    isAndroid,
    isInIframe,
    isDevSandbox,
    publishedUrl,
    install,
  };
}
