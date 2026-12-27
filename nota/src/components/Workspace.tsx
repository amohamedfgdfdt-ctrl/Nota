import type { ReactNode } from 'react'
import { Link } from '../lib/router.tsx'
import { Logo } from './Logo.tsx'
import { LanguageSwitch, secondary } from './ui.tsx'
import { useI18n } from '../i18n/index.tsx'

export function Workspace({ title, subtitle, children, actions }: {
  title: string
  subtitle?: string
  children: ReactNode
  actions?: ReactNode
}) {
  const { t } = useI18n()
  return (
    <div className="min-h-screen bg-cream">
      <header className="sticky top-0 z-20 border-b border-deep/10 bg-cream/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 sm:px-6">
          <Link to="/" className="shrink-0"><Logo /></Link>
          <nav className="ms-auto flex items-center gap-1 sm:gap-3">
            <Link to="/assets" className="min-h-10 rounded-lg px-3 py-2 text-sm font-semibold text-deep hover:bg-white">{t('assetsTitle')}</Link>
            <Link to="/account" className="min-h-10 rounded-lg px-3 py-2 text-sm font-semibold text-deep hover:bg-white">{t('account')}</Link>
            <LanguageSwitch />
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-deep sm:text-4xl">{title}</h1>
            {subtitle && <p className="mt-2 max-w-2xl text-sm leading-6 text-forest/70 sm:text-base">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
        {children}
      </main>
      <footer className="border-t border-deep/10 px-4 py-6 text-center text-xs text-forest/55">
        NOTA · {t('tagline')}
      </footer>
    </div>
  )
}

export const subtleButton = `${secondary} min-h-10 rounded-lg px-4 text-sm`
