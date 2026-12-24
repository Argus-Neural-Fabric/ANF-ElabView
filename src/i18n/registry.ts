import enJson from './locales/en.json';
import zhCnJson from './locales/zh-CN.json';
import type {
  LocaleCode,
  LocaleMetadata,
  LocalePack,
  MessageCatalog,
  MessageKey,
  TranslationParams,
} from './types';

const FALLBACK_LOCALE: LocaleCode = 'en';

const packs = new Map<LocaleCode, LocalePack>();
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const fn of listeners) fn();
}

/**
 * Registers a built-in or community language pack at runtime.
 * Partial packs automatically fall back to English for missing keys.
 */
export function registerLocale(pack: LocalePack): void {
  const existing = packs.get(pack.meta.code);
  packs.set(pack.meta.code, {
    meta: { ...pack.meta },
    messages: existing
      ? { ...existing.messages, ...pack.messages }
      : { ...pack.messages },
  });
  notifyListeners();
}

export function subscribeLocaleRegistry(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAvailableLocales(): LocaleMetadata[] {
  return Array.from(packs.values()).map((p) => p.meta);
}

export function getLocalePack(code: LocaleCode): LocalePack | undefined {
  return packs.get(code);
}

/**
 * Resolves a browser/user locale string to the best registered locale code:
 * exact match -> primary language prefix (e.g. `zh-TW` -> `zh-CN`, `en-US` -> `en`) -> `en`.
 */
export function resolveLocale(preferred?: string | null): LocaleCode {
  if (!preferred) return FALLBACK_LOCALE;
  const trimmed = preferred.trim();
  if (packs.has(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase();
  for (const code of packs.keys()) {
    if (code.toLowerCase() === lower) return code;
  }

  const prefix = lower.split('-')[0];
  if (prefix) {
    for (const code of packs.keys()) {
      if (code.toLowerCase().split('-')[0] === prefix) return code;
    }
  }

  return FALLBACK_LOCALE;
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, key: string) => {
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      return String(params[key]);
    }
    return full;
  });
}

/**
 * Pure, React-free translation function with per-key fallback to English.
 */
export function translate(
  locale: LocaleCode,
  key: MessageKey,
  params?: TranslationParams
): string {
  const activePack = packs.get(resolveLocale(locale));
  const fallbackPack = packs.get(FALLBACK_LOCALE);
  const template =
    activePack?.messages[key] ?? fallbackPack?.messages[key] ?? String(key);
  return interpolate(template, params);
}

/**
 * Returns canonical English keys missing from a given locale pack.
 * Useful for automated CI checks on community translations.
 */
export function getMissingKeys(locale: LocaleCode): MessageKey[] {
  const canonical = packs.get(FALLBACK_LOCALE)?.messages as Partial<MessageCatalog> | undefined;
  const target = packs.get(locale)?.messages;
  if (!canonical || !target) return canonical ? (Object.keys(canonical) as MessageKey[]) : [];
  return (Object.keys(canonical) as MessageKey[]).filter((k) => {
    const val = target[k];
    return typeof val !== 'string' || val.length === 0;
  });
}

// Register built-in packs
registerLocale(enJson as LocalePack);
registerLocale(zhCnJson as LocalePack);
