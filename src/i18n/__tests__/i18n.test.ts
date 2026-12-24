import { describe, expect, it } from 'vitest';
import {
  getAvailableLocales,
  getMissingKeys,
  registerLocale,
  resolveLocale,
  translate,
} from '../registry';

describe('Decoupled i18n library', () => {
  it('ships complete EN and ZH-CN catalogs with 100% key parity', () => {
    const codes = getAvailableLocales().map((m) => m.code);
    expect(codes).toContain('en');
    expect(codes).toContain('zh-CN');
    expect(getMissingKeys('en')).toEqual([]);
    expect(getMissingKeys('zh-CN')).toEqual([]);
  });

  it('resolves browser locales with exact and prefix matching', () => {
    expect(resolveLocale('zh-CN')).toBe('zh-CN');
    expect(resolveLocale('zh-TW')).toBe('zh-CN');
    expect(resolveLocale('zh')).toBe('zh-CN');
    expect(resolveLocale('en-US')).toBe('en');
    expect(resolveLocale('fr-FR')).toBe('en');
    expect(resolveLocale(undefined)).toBe('en');
  });

  it('interpolates parameters cleanly in both built-in languages', () => {
    expect(translate('en', 'inspector.selectedCount', { count: 4 })).toBe('4 sel');
    expect(translate('zh-CN', 'inspector.selectedCount', { count: 4 })).toBe('已选 4');
    expect(translate('en', 'toast.snapRestoredPartial', { matched: 12, skipped: 2 })).toBe(
      'Snapshot restored (12 matched, 2 stale path(s) skipped)'
    );
    expect(translate('zh-CN', 'toast.snapRestoredPartial', { matched: 12, skipped: 2 })).toBe(
      '已恢复快照（匹配 12 项，跳过 2 个失效路径）'
    );
  });

  it('supports runtime community locale registration with automatic EN fallback', () => {
    registerLocale({
      meta: {
        code: 'ja',
        nativeName: '日本語',
        englishName: 'Japanese',
        direction: 'ltr',
        authors: ['Community Test'],
      },
      messages: {
        'toolbar.fit': '全体表示',
      },
    });
    expect(resolveLocale('ja-JP')).toBe('ja');
    expect(translate('ja', 'toolbar.fit')).toBe('全体表示');
    // Un-translated key gracefully falls back to English
    expect(translate('ja', 'toolbar.importIr')).toBe('Import IR');
    expect(getMissingKeys('ja').length).toBeGreaterThan(0);
  });
});
