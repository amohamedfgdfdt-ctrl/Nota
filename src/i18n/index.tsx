import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { en, type Key } from './en.ts'
import { ar } from './ar.ts'
import { read, write } from '../lib/storage.ts'

export type Locale = 'en' | 'ar'
type Ctx = { locale: Locale; setLocale: (l: Locale) => void; t: (k: Key) => string; date: (iso: string) => string }
const I18n = createContext<Ctx>(null!)
export const useI18n = () => useContext(I18n)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, set] = useState<Locale>(() => {
    const saved = read('nota.locale')
    if (saved === 'en' || saved === 'ar') return saved
    return navigator.language.startsWith('ar') ? 'ar' : 'en'
  })
  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr'
  }, [locale])
  const value = useMemo<Ctx>(() => ({
    locale,
    setLocale: (l) => { write('nota.locale', l); set(l) },
    t: (k) => (locale === 'ar' ? ar : en)[k],
    date: (iso) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'long' }).format(new Date(iso)),
  }), [locale])
  return <I18n.Provider value={value}>{children}</I18n.Provider>
}
