import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getAvailableLocales,
  registerLocale,
  resolveLocale,
  subscribeLocaleRegistry,
  translate,
} from './registry';
import type {
  LocaleCode,
  LocaleMetadata,
  LocalePack,
  MessageKey,
  TranslationParams,
} from './types';

const STORAGE_KEY = 'anf-elabview.locale';

export type TranslateFn = (key: MessageKey, params?: TranslationParams) => string;

interface I18nContextValue {
  locale: LocaleCode;
  setLocale: (next: LocaleCode) => void;
  t: TranslateFn;
  locales: LocaleMetadata[];
  registerLocale: (pack: LocalePack) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function detectInitialLocale(): LocaleCode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) return resolveLocale(saved);
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  if (typeof navigator !== 'undefined') {
    return resolveLocale(navigator.language);
  }
  return 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleCode>(detectInitialLocale);
  const [locales, setLocales] = useState<LocaleMetadata[]>(() => getAvailableLocales());

  useEffect(() => {
    return subscribeLocaleRegistry(() => {
      setLocales(getAvailableLocales());
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: LocaleCode) => {
    const resolved = resolveLocale(next);
    setLocaleState(resolved);
    try {
      window.localStorage.setItem(STORAGE_KEY, resolved);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const t = useCallback<TranslateFn>(
    (key, params) => translate(locale, key, params),
    [locale]
  );

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, t, locales, registerLocale }),
    [locale, setLocale, t, locales]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
