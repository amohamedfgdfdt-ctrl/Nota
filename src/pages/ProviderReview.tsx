import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { api } from '../lib/api.ts'
import { ApiError } from '../lib/supabase.ts'
import { navigate } from '../lib/router.tsx'
import { Button, field, Notice } from '../components/ui.tsx'
import { Workspace } from '../components/Workspace.tsx'

type Application = {
  id: string; provider_id: string; legal_name: string; description: string; service_categories: string[]
  contact_email: string; contact_phone: string | null; service_region: string; status: string
  submitted_at: string | null; review_note: string | null
  evidence: { id: string; file_name: string; href: string }[]
}

export function ProviderReview() {
  const { t } = useI18n()
  const [rows, setRows] = useState<Application[]>([])
  const [notes, setNotes] = useState<Record<string,string>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<Key | null>(null)
  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      if (!(await api.session())) return navigate('/login', true)
      const data = await api.rest('provider_applications?select=id,provider_id,legal_name,description,service_categories,contact_email,contact_phone,service_region,status,submitted_at,review_note&status=in.(pending_review,needs_info)&order=submitted_at.asc')
      const enriched = await Promise.all((data as Application[]).map(async app => {
        const evidence = await api.rest(`provider_application_evidence?application_id=eq.${encodeURIComponent(app.id)}&select=id,file_name,object_path`)
        const links = await Promise.all(evidence.map(async (item: any) => ({ id: item.id, file_name: item.file_name, href: await api.createSignedUrl('nota-provider-evidence', item.object_path, 300) })))
        return { ...app, evidence: links }
      }))
      setRows(enriched)
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  async function review(id: string, decision: 'approved'|'rejected'|'needs_info') {
    setBusy(id); setError(null)
    try {
      await api.rpc('review_provider_application', { p_application_id: id, p_decision: decision, p_note: notes[id] ?? '' })
      await load()
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setBusy('') }
  }

  return <Workspace title={t('providerReviewTitle')} subtitle={t('providerReviewSubtitle')}>
    {error && <div className="mb-4"><Notice tone="error">{t(error)}</Notice></div>}
    {loading ? <div role="status" className="rounded-2xl bg-white p-8 text-center">{t('loading')}</div>
      : rows.length === 0 ? <Notice>{t('noProviderApplications')}</Notice>
      : <div className="space-y-4">{rows.map(app => <article key={app.id} className="rounded-2xl border border-deep/10 bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-forest/50">{t('applicationStatus')}: {t(app.status as Key)}</p><h2 className="mt-1 text-xl font-semibold text-deep">{app.legal_name}</h2><p className="mt-1 text-sm text-forest/60">{app.service_region} · {app.service_categories.join('، ')}</p></div><span className="rounded-full bg-cream px-3 py-1 text-xs font-semibold">{app.contact_email}</span></div>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-forest/75">{app.description}</p>
        {app.evidence.length > 0 && <div className="mt-4 rounded-xl bg-cream p-4"><p className="text-sm font-semibold text-deep">{t('providerEvidence')}</p><ul className="mt-2 space-y-2">{app.evidence.map(file => <li key={file.id}><a href={file.href} target="_blank" rel="noreferrer" className="text-sm font-semibold text-deep underline">{file.file_name}</a></li>)}</ul></div>}
        {app.contact_phone && <p className="mt-2 text-sm text-forest/60"><bdi dir="ltr">{app.contact_phone}</bdi></p>}
        <label className="mt-5 block text-sm font-semibold">{t('reviewNote')}<textarea value={notes[app.id] ?? app.review_note ?? ''} onChange={e => setNotes(v => ({...v,[app.id]:e.target.value}))} maxLength={1200} className={field+' mt-1.5 min-h-20 py-3'}/></label>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" disabled={busy===app.id} onClick={() => void review(app.id,'approved')}>{t('approveProvider')}</Button>
          <button type="button" disabled={busy===app.id} onClick={() => void review(app.id,'needs_info')} className="min-h-12 rounded-xl border border-deep/20 px-4 text-sm font-semibold text-deep">{t('requestMoreInfo')}</button>
          <button type="button" disabled={busy===app.id} onClick={() => void review(app.id,'rejected')} className="min-h-12 rounded-xl border border-danger/30 px-4 text-sm font-semibold text-danger">{t('rejectProvider')}</button>
        </div>
      </article>)}</div>}
  </Workspace>
}
