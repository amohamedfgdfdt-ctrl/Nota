import { test } from 'node:test'
import assert from 'node:assert/strict'
import { en } from '../src/i18n/en.ts'
import { ar } from '../src/i18n/ar.ts'
import { assetSchema, check, signUpSchema } from '../src/lib/validation.ts'
import { ApiError, createClient, recoveryToken } from '../src/lib/supabase.ts'

test('both languages define the same, non-empty strings', () => {
  assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort())
  for (const v of [...Object.values(en), ...Object.values(ar)]) assert.ok(v.trim())
})
test('sign-up validation is per account type and drops extra fields', () => {
  const base = { display_name: 'A', email: ' A@B.CO ', password: '0123456789' }
  const bad = check(signUpSchema, { ...base, account_type: 'business' })
  assert.equal(Object.keys(bad.errors!).join(), 'organization_name')
  const ok = check(signUpSchema, { ...base, account_type: 'individual', status: 'verified' })
  assert.equal(ok.data!.email, 'a@b.co')
  assert.ok(!('status' in ok.data!))
  assert.ok(check(signUpSchema, { ...base, account_type: 'admin' }).errors)
})
test('only recovery links yield a token', () => {
  assert.equal(recoveryToken('#access_token=x&type=recovery'), 'x')
  assert.equal(recoveryToken('#access_token=x&type=signup'), null)
})
test('unconfigured client sends nothing', async () => {
  const c = createClient('', '', () => { throw new Error('must not fetch') })
  await assert.rejects(c.signIn('a@b.co', 'x'), (e: ApiError) => e.key === 'errConfig')
})
test('an expired session refreshes once for concurrent requests', async () => {
  let refreshes = 0
  const c = createClient('http://x', 'anon', async (input) => {
    const url = String(input)
    if (url.includes('grant_type=password')) return Response.json({ access_token: 'old', refresh_token: 'r1', expires_in: 0, user: { id: 'u' } })
    if (url.includes('grant_type=refresh_token')) { refreshes++; return Response.json({ access_token: 'new', refresh_token: 'r2', expires_in: 3600, user: { id: 'u' } }) }
    return Response.json([])
  })
  await c.signIn('a@b.co', 'p')
  await Promise.all([c.rest('profiles'), c.rest('providers'), c.rest('organizations')])
  assert.equal(refreshes, 1)
})
test('server error codes become translated keys', async () => {
  const c = createClient('http://x', 'anon', async () => Response.json({ error_code: 'invalid_credentials' }, { status: 400 }))
  await assert.rejects(c.signIn('a@b.co', 'p'), (e: ApiError) => e.key === 'errCredentials')
})


test('asset registration accepts universal categories and treats optional values as null', () => {
  const valid = check(assetSchema, {
    category_key: 'industrial_equipment', name: 'Workshop compressor', brand: '', model: 'C-20',
    serial_number: '', purchase_date: '', description: '', is_public: false,
  })
  assert.equal(valid.data?.category_key, 'industrial_equipment')
  assert.equal(valid.data?.brand, null)
  assert.equal(valid.data?.serial_number, null)
  assert.equal(valid.data?.purchase_date, null)
  assert.ok(check(assetSchema, { category_key: 'vehicles', name: 'Car', brand: '', model: '', serial_number: '', purchase_date: '2026-99-45', description: '', is_public: false }).errors)
  assert.ok(check(assetSchema, {
    category_key: 'unknown', name: '', brand: '', model: '', serial_number: '',
    purchase_date: '', description: '', is_public: false,
  }).errors)
})
