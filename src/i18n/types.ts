import type enCatalog from './locales/en.json';

export type LocaleCode = string;

export type BuiltInLocale = 'en' | 'zh-CN';

export type MessageCatalog = typeof enCatalog.messages;

export type MessageKey = keyof MessageCatalog;

export type TranslationParams = Record<string, string | number>;

export interface LocaleMetadata {
  code: LocaleCode;
  nativeName: string;
  englishName: string;
  direction: 'ltr' | 'rtl';
  authors?: string[];
}

export interface LocalePack {
  meta: LocaleMetadata;
  messages: Partial<MessageCatalog>;
}
