import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'nexpay:balance-hidden';

/** Preferência de ocultar o saldo, persistida no aparelho. */
export function useBalanceVisibility(): { hidden: boolean; toggle: () => void } {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((value) => {
        if (active) setHidden(value === 'true');
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const toggle = useCallback(() => {
    setHidden((current) => {
      const next = !current;
      AsyncStorage.setItem(STORAGE_KEY, String(next)).catch(() => undefined);
      return next;
    });
  }, []);

  return { hidden, toggle };
}
