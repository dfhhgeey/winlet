/**
 * Лёгкий модуль двуязычной локализации (RU / EN) без сторонних зависимостей и ~0% CPU в простое.
 * Дефолтный язык задаётся через VITE_DEFAULT_LANG ("en" для eng-сборки, "ru" для rus-сборки)
 * и синхронизируется с полем `config.language` из Rust.
 */

export type AppLanguage = 'ru' | 'en';

export function getDefaultAppLanguage(): AppLanguage {
  const envLang = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_DEFAULT_LANG;
  return envLang?.toLowerCase() === 'en' ? 'en' : 'ru';
}

let currentLang: AppLanguage = getDefaultAppLanguage();
const langListeners = new Set<(lang: AppLanguage) => void>();

export function normalizeAppLanguage(raw: string | undefined): AppLanguage {
  return raw?.trim().toLowerCase() === 'en' ? 'en' : 'ru';
}

export function getLang(): AppLanguage {
  return currentLang;
}

export function isEn(): boolean {
  return currentLang === 'en';
}

export function setLang(raw: string | undefined): boolean {
  const next = normalizeAppLanguage(raw);
  if (next === currentLang) return false;
  currentLang = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
  for (const listener of langListeners) {
    listener(next);
  }
  return true;
}

export function subscribeLang(listener: (lang: AppLanguage) => void): () => void {
  langListeners.add(listener);
  return () => {
    langListeners.delete(listener);
  };
}

/** Возвращает русскую или английскую строку согласно текущему языку */
export function tr(ru: string, en: string): string {
  return currentLang === 'en' ? en : ru;
}
