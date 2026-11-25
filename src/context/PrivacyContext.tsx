import React, { createContext, useCallback, useContext, useState } from 'react';
import { CurrencyCode } from '../types/finance';
import { formatCurrency } from '../utils/financeMath';

const PRIVACY_STORAGE_KEY = 'kaudal-privacy-hide-v1';

interface PrivacyContextValue {
  hideAmounts: boolean;
  toggleHideAmounts: () => void;
  setHideAmounts: (val: boolean) => void;
  maskText: (text: string) => string;
  maskMoney: (
    amount: number,
    currency?: CurrencyCode,
    compact?: boolean
  ) => string;
}

const PrivacyContext = createContext<PrivacyContextValue>({
  hideAmounts: false,
  toggleHideAmounts: () => {},
  setHideAmounts: () => {},
  maskText: (t) => t,
  maskMoney: (amount, currency = 'USD', compact = false) =>
    formatCurrency(amount, currency, compact),
});

export const PrivacyProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [hideAmounts, setHideState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PRIVACY_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const setHideAmounts = useCallback((val: boolean) => {
    setHideState(val);
    try {
      localStorage.setItem(PRIVACY_STORAGE_KEY, val ? 'true' : 'false');
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const toggleHideAmounts = useCallback(() => {
    setHideState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(PRIVACY_STORAGE_KEY, next ? 'true' : 'false');
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const maskText = useCallback(
    (text: string) => (hideAmounts ? '••••' : text),
    [hideAmounts]
  );

  const maskMoney = useCallback(
    (amount: number, currency: CurrencyCode = 'USD', compact = false) =>
      hideAmounts ? '••••' : formatCurrency(amount, currency, compact),
    [hideAmounts]
  );

  return (
    <PrivacyContext.Provider
      value={{
        hideAmounts,
        toggleHideAmounts,
        setHideAmounts,
        maskText,
        maskMoney,
      }}
    >
      {children}
    </PrivacyContext.Provider>
  );
};

export function usePrivacy(): PrivacyContextValue {
  return useContext(PrivacyContext);
}
