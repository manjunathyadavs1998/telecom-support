import { z } from 'zod'

const INDIAN_MOBILE = /^[6-9]\d{9}$/

/**
 * 01 frontend.md §14 FE-E1: a 10-digit Indian mobile (spaces and hyphens ignored) becomes `+91…`, the E.164 form customer
 * usernames are stored in. Anything else (employee IDs, incl. hyphenated ones, or a full `+…` number) is kept as typed.
 */
export function normaliseUsername(value: string): string {
  const compact = value.replace(/[\s-]/g, '')
  return INDIAN_MOBILE.test(compact) ? `+91${compact}` : value
}

/** Login form (frontend.md §6, FE-E1): the username is trimmed (and a 10-digit mobile gets +91), the password never is. */
export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, 'Enter your mobile number or employee ID')
    .max(64, 'Enter your mobile number or employee ID (at most 64 characters)')
    .transform(normaliseUsername),
  password: z.string().min(1, 'Enter your password').max(128, 'Enter your password (at most 128 characters)'),
})

export type LoginValues = z.infer<typeof loginSchema>

export const LOGIN_FIELDS = ['username', 'password'] as const satisfies readonly (keyof LoginValues)[]
