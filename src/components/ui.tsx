import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { useI18n } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { Link } from '../lib/router.tsx'
import { Logo } from './Logo.tsx'

export const primary = 'inline-flex min-h-12 items-center justify-center rounded-lg bg-emerald px-6 font-semibold text-forest hover:bg-champagne disabled:opacity-60'
export const secondary = 'inline-flex min-h-12 items-center justify-center rounded-lg border border-deep px-6 font-semibold text-deep hover:bg-deep hover:text-cream'
export const field = 'nota-field min-h-12 w-full rounded-xl border border-deep/20 bg-white px-4 text-base shadow-sm transition-colors hover:border-deep/40 focus:border-emerald focus:ring-2 focus:ring-emerald/20'

export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`${primary} ${props.className ?? ''}`} />
}
export function Field({ label, hint, error, ...input }: { label: Key; hint?: Key; error?: Key } & InputHTMLAttributes<HTMLInputElement>) {
  const { t } = useI18n()
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{t(label)}</label>
      <input id={id} className={field} aria-invalid={Boolean(error)} aria-describedby={`${id}-n`}
        dir={input.type === 'email' || input.type === 'password' || input.type === 'date' ? 'ltr' : 'auto'}
        lang={input.type === 'date' ? 'en-GB' : undefined} {...input} />
      <p id={`${id}-n`} className={`mt-1 text-sm ${error ? 'text-danger' : 'text-forest/70'}`}>
        {error ? t(error) : hint ? t(hint) : null}
      </p>
    </div>
  )
}
export function Notice({ tone = 'info', children }: { tone?: 'info' | 'error'; children: ReactNode }) {
  return <p role={tone === 'error' ? 'alert' : 'status'}
    className={`rounded-lg border-s-4 bg-white p-4 text-sm ${tone === 'error' ? 'border-danger text-danger' : 'border-emerald'}`}>{children}</p>
}
export function LanguageSwitch({ light = false }: { light?: boolean }) {
  const { t, locale, setLocale } = useI18n()
  const other = locale === 'en' ? 'ar' : 'en'
  return <button type="button" lang={other} onClick={() => setLocale(other)}
    className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${light ? 'text-cream' : 'text-deep'}`}>{t('language')}</button>
}
export function Narrow({ title, children }: { title: Key; children: ReactNode }) {
  const { t } = useI18n()
  return (
    <>
      <header className="mx-auto flex max-w-md items-center justify-between px-5 py-4">
        <Link to="/" className="py-1"><Logo /></Link><LanguageSwitch />
      </header>
      <main className="mx-auto max-w-md px-5 pb-16 pt-6">
        <h1 className="mb-6 text-3xl font-semibold tracking-tight text-deep">{t(title)}</h1>
        {children}
      </main>
    </>
  )
}
