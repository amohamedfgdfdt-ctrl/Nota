import { z } from 'zod'
import type { Key } from '../i18n/en.ts'

const text = (max: number) => z.string().trim().min(1, 'errRequired').max(max, 'errTooLong')
export const email = z.string().trim().toLowerCase().email('errEmail')
export const password = z.string().min(10, 'errPassword').max(72, 'errTooLong')

export const signUpSchema = z.discriminatedUnion('account_type', [
  z.object({ account_type: z.literal('individual'), display_name: text(80), email, password }),
  z.object({ account_type: z.literal('business'), display_name: text(80), organization_name: text(120), email, password }),
  z.object({
    account_type: z.literal('provider'), display_name: text(80), email, password,
    provider_kind: z.enum(['technician', 'workshop', 'maintenance_company', 'authorized_service']),
  }),
])
export const loginSchema = z.object({ email, password: z.string().min(1, 'errRequired') })
export const profileSchema = z.object({ display_name: text(80) })

export type Errors = Partial<Record<string, Key>>
export function check<T extends z.ZodTypeAny>(schema: T, input: unknown):
  { data: z.output<T>; errors?: undefined } | { data?: undefined; errors: Errors } {
  const r = schema.safeParse(input)
  if (r.success) return { data: r.data }
  return { errors: Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message as Key])) }
}


const optionalText = (max: number) => z.string().trim().max(max, 'errTooLong').transform((value) => value || null)
export const assetSchema = z.object({
  category_key: z.enum(['vehicles', 'electronics', 'appliances', 'furniture', 'industrial_equipment', 'machinery', 'other']),
  name: text(120),
  brand: optionalText(100),
  model: optionalText(100),
  serial_number: optionalText(120),
  purchase_date: z.string().max(10).transform((value) => value || null)
    .refine((value) => {
      if (value === null) return true
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
      const date = new Date(`${value}T00:00:00.000Z`)
      return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
    }, 'errRequired'),
  description: optionalText(2000),
  is_public: z.boolean(),
})
