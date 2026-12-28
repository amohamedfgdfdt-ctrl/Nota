import { useState, type FormEvent } from 'react'
import { useI18n } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { api } from '../lib/api.ts'
import { ApiError } from '../lib/supabase.ts'
import { check, email, loginSchema, password, signUpSchema, type Errors } from '../lib/validation.ts'
import { absoluteHref, Link, navigate } from '../lib/router.tsx'
import { Button, Field, Select, field, Narrow, Notice } from '../components/ui.tsx'
import { z } from 'zod'

/** Shared submit handling: field errors, server errors, and a busy state. */
export function useForm() {
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState<Key | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = <T extends z.ZodTypeAny>(schema: T, action: (data: z.output<T>) => Promise<unknown>) =>
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault()
      setError(null); setDone(false)
      const r = check(schema, Object.fromEntries(new FormData(e.currentTarget)))
      setErrors(r.errors ?? {})
      if (r.errors) return
      setBusy(true)
      try { await action(r.data); setDone(true) }
      catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
      finally { setBusy(false) }
    }
  return { errors, error, done, busy, submit }
}
const redirect = (path: string) => absoluteHref(path)
const link = 'inline-flex min-h-11 items-center font-semibold text-deep underline underline-offset-4'

export function SignUp() {
  const { t, locale } = useI18n()
  const f = useForm()
  const [type, setType] = useState<'individual' | 'business' | 'provider'>('individual')
  const [confirm, setConfirm] = useState(false)
  return (
    <Narrow title="signupTitle" wide>
      {confirm ? <><Notice>{t('checkEmail')}</Notice><Link to="/login" className={link}>{t('login')}</Link></> : (
        <form noValidate className="grid gap-3 md:grid-cols-2" onSubmit={f.submit(signUpSchema, async ({ email, password, ...meta }) => {
          const r = await api.signUp(email, password, { ...meta, locale }, redirect('/login'))
          r.signedIn ? navigate('/account') : setConfirm(true)
        })}>
          <fieldset className="mb-1 md:col-span-2">
            <legend className="mb-2 text-sm font-semibold">{t('accountType')}</legend>
            <div className="grid gap-2 sm:grid-cols-3">{(['individual', 'business', 'provider'] as const).map((v) => (
              <label key={v} className="mb-2 flex cursor-pointer items-center gap-3 rounded-lg border border-deep/30 bg-white p-3 has-[:checked]:border-deep has-[:checked]:ring-2 has-[:checked]:ring-emerald">
                <input type="radio" name="account_type" value={v} checked={type === v} onChange={() => setType(v)} className="size-5 accent-deep" />
                <span><span className="block font-semibold">{t(v)}</span><span className="block text-sm text-forest/70">{t(`${v}Hint`)}</span></span>
              </label>
            ))}</div>
          </fieldset>
          <Field name="display_name" label={type === 'provider' ? 'providerName' : 'name'} error={f.errors.display_name} autoComplete={type === 'provider' ? 'organization' : 'name'} />
          {type === 'business' && <Field name="organization_name" label="orgName" error={f.errors.organization_name} autoComplete="organization" />}
          {type === 'provider' && (
            <label className="block pb-3 text-sm font-semibold">{t('providerKind')}
              <Select name="provider_kind" className={`${field} mt-1.5 font-normal`}>
                {(['technician', 'workshop', 'maintenance_company', 'authorized_service'] as const).map((k) => <option key={k} value={k}>{t(k)}</option>)}
              </Select>
            </label>
          )}
          <Field name="email" type="email" label="email" error={f.errors.email} autoComplete="email" />
          <Field name="password" type="password" label="password" hint="passwordHint" error={f.errors.password} autoComplete="new-password" />
          {f.error && <Notice tone="error">{t(f.error)}</Notice>}
          <Button type="submit" disabled={f.busy} className="w-full md:col-span-2">{t('createAccount')}</Button>
          <Link to="/login" className={`${link} md:col-span-2`}>{t('haveAccount')}</Link>
        </form>
      )}
    </Narrow>
  )
}

export function Login() {
  const { t } = useI18n()
  const f = useForm()
  return (
    <Narrow title="loginTitle">
      <form noValidate className="space-y-3" onSubmit={f.submit(loginSchema, async (d) => {
        await api.signIn(d.email, d.password); navigate('/account')
      })}>
        <Field name="email" type="email" label="email" error={f.errors.email} autoComplete="email" />
        <Field name="password" type="password" label="password" error={f.errors.password} autoComplete="current-password" />
        {f.error && <Notice tone="error">{t(f.error)}</Notice>}
        <Button type="submit" disabled={f.busy} className="w-full">{t('login')}</Button>
        <div className="flex flex-wrap justify-between gap-x-4">
          <Link to="/forgot" className={link}>{t('forgot')}</Link><Link to="/signup" className={link}>{t('noAccount')}</Link>
        </div>
      </form>
    </Narrow>
  )
}

export function Forgot() {
  const { t } = useI18n()
  const f = useForm()
  return (
    <Narrow title="forgotTitle">
      <form noValidate className="space-y-3" onSubmit={f.submit(z.object({ email }), (d) => api.recover(d.email, redirect('/reset')))}>
        <Field name="email" type="email" label="email" error={f.errors.email} autoComplete="email" />
        {f.error && <Notice tone="error">{t(f.error)}</Notice>}
        {f.done && <Notice>{t('linkSent')}</Notice>}
        <Button type="submit" disabled={f.busy} className="w-full">{t('sendLink')}</Button>
        <Link to="/login" className={link}>{t('login')}</Link>
      </form>
    </Narrow>
  )
}

export function Reset({ token }: { token: string | null }) {
  const { t } = useI18n()
  const f = useForm()
  return (
    <Narrow title="resetTitle">
      {!token ? <><Notice tone="error">{t('linkExpired')}</Notice><Link to="/forgot" className={link}>{t('sendLink')}</Link></>
        : f.done ? <><Notice>{t('passwordSaved')}</Notice><Link to="/login" className={link}>{t('login')}</Link></> : (
          <form noValidate className="space-y-3" onSubmit={f.submit(z.object({ password }), (d) => api.updatePassword(token, d.password))}>
            <Field name="password" type="password" label="newPassword" hint="passwordHint" error={f.errors.password} autoComplete="new-password" />
            {f.error && <Notice tone="error">{t(f.error)}</Notice>}
            <Button type="submit" disabled={f.busy} className="w-full">{t('savePassword')}</Button>
          </form>
        )}
    </Narrow>
  )
}
