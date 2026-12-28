import { Children, isValidElement, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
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
export function FileField({ name, label, accept, multiple = false, hint }: { name: string; label: Key; accept: string; multiple?: boolean; hint?: Key }) {
  const { t } = useI18n()
  const id = useId()
  const [fileNames, setFileNames] = useState<string[]>([])
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{t(label)}</label>
      <div className="flex min-h-12 min-w-0 items-center gap-3 rounded-xl border border-deep/20 bg-white px-3 py-2 shadow-sm">
        <input id={id} name={name} type="file" accept={accept} multiple={multiple} className="peer sr-only"
          onChange={(event) => setFileNames(Array.from(event.currentTarget.files ?? []).map(file => file.name))} />
        <label htmlFor={id} className="inline-flex min-h-9 shrink-0 cursor-pointer items-center rounded-lg border border-deep/15 bg-cream px-3 text-sm font-semibold text-deep hover:bg-champagne peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-emerald">{t('chooseFiles')}</label>
        <span className="min-w-0 flex-1 truncate text-sm text-forest/60" aria-live="polite" title={fileNames.join('، ')}>
          {fileNames.length ? fileNames.join('، ') : t('noFileChosen')}
        </span>
      </div>
      {hint && <p className="mt-1 text-xs text-forest/55">{t(hint)}</p>}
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
export function Narrow({ title, children, wide = false }: { title: Key; children: ReactNode; wide?: boolean }) {
  const { t } = useI18n()
  return (
    <>
      <header className={`mx-auto flex ${wide ? 'max-w-3xl' : 'max-w-md'} items-center justify-between px-5 py-4`}>
        <Link to="/" className="py-1"><Logo /></Link><LanguageSwitch />
      </header>
      <main className={`mx-auto ${wide ? 'max-w-3xl pb-8 pt-3' : 'max-w-md pb-16 pt-6'} px-5`}>
        <h1 className="mb-6 text-3xl font-semibold tracking-tight text-deep">{t(title)}</h1>
        {children}
      </main>
    </>
  )
}

type SelectProps = {
  value?: string
  defaultValue?: string
  onChange?: (event: { target: { value: string } }) => void
  children: ReactNode
  className?: string
  name?: string
  required?: boolean
  disabled?: boolean
  'aria-label'?: string
}
export function Select({ value, defaultValue, onChange, children, className = field, name, required, disabled, 'aria-label': ariaLabel }: SelectProps) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [invalid, setInvalid] = useState(false)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const options = Children.toArray(children).filter(isValidElement).map((child: any) => ({
    value: String(child.props.value ?? child.props.children ?? ''),
    label: child.props.children,
    disabled: Boolean(child.props.disabled),
  }))
  const selected = value !== undefined ? value : defaultValue !== undefined ? defaultValue : options[0]?.value ?? ''
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === selected))
  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', key) }
  }, [open])
  const choose = (index: number) => {
    const option = options[index]
    if (!option || option.disabled) return
    onChange?.({ target: { value: option.value } })
    setOpen(false)
  }
  const move = (direction: number) => {
    let next = active
    for (let i = 0; i < options.length; i++) {
      next = (next + direction + options.length) % options.length
      if (!options[next]?.disabled) { setActive(next); break }
    }
  }
  return <div ref={root} className="relative w-full" onSubmitCapture={event => { if (required && !selected) { event.preventDefault(); setInvalid(true); trigger.current?.focus() } }}>
    {name && <input type="hidden" name={name} value={selected} />}
    <button ref={trigger} id={id} type="button" disabled={disabled} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open}
      aria-required={required} aria-invalid={invalid || undefined} className={className + ' flex w-full items-center justify-between gap-3 text-start ' + (invalid ? 'border-danger ring-2 ring-danger/15' : '')}
      onClick={() => { setActive(selectedIndex); setOpen(v => !v) }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (!open) setOpen(true); move(event.key === 'ArrowDown' ? 1 : -1) }
        else if (event.key === 'Home') { event.preventDefault(); setActive(0); setOpen(true) }
        else if (event.key === 'End') { event.preventDefault(); setActive(options.length - 1); setOpen(true) }
        else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (open) choose(active); else setOpen(true) }
        else if (event.key === 'Escape') setOpen(false)
      }}>
      <span className="min-w-0 truncate">{options[selectedIndex]?.label ?? '—'}</span>
      <svg aria-hidden="true" viewBox="0 0 20 20" className={'size-4 shrink-0 transition-transform ' + (open ? 'rotate-180' : '')} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m5 7 5 5 5-5"/></svg>
    </button>
    {open && <ul role="listbox" aria-labelledby={id} className="absolute inset-x-0 top-[calc(100%+.35rem)] z-50 max-h-60 overflow-y-auto rounded-xl border border-deep/15 bg-white p-1 shadow-xl">
      {options.map((option, index) => <li key={option.value} role="option" aria-selected={selected === option.value} aria-disabled={option.disabled}>
        <button type="button" disabled={option.disabled} className={'min-h-11 w-full rounded-lg px-3 text-start text-sm hover:bg-cream focus:bg-cream focus:outline-none ' + (active === index ? 'bg-cream' : '') + ' ' + (selected === option.value ? 'font-semibold text-deep' : 'text-forest')}
          onMouseEnter={() => setActive(index)} onClick={() => { choose(index); setInvalid(false) }}>{option.label}</button>
      </li>)}
    </ul>}
  </div>
}
