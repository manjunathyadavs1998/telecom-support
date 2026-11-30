import { bypass, http, HttpResponse } from 'msw'
import type { Me, Permission } from '@/types/api'

const ASSISTANT_PERMISSION: Permission = 'assistant.use'

/**
 * 07-ai-assistant/frontend.md §7.2 (dev-only, mock mode): `/me` passes through to the real backend, and a BUSINESS_ANALYST
 * (so also a BUSINESS_AUDITOR, who holds that role) gets `assistant.use`, mirroring the planned server grant (BUS-04.2).
 * It never removes anything. Removed when the backend grants the permission (OQ 7).
 */
export const meAugment = http.get('/api/v1/auth/me', async ({ request }) => {
  const response = await fetch(bypass(request))
  if (!response.ok) return response
  const me = (await response.json()) as Me
  const permissions =
    me.roles.includes('BUSINESS_ANALYST') && !me.permissions.includes(ASSISTANT_PERMISSION)
      ? [...me.permissions, ASSISTANT_PERMISSION]
      : me.permissions
  return HttpResponse.json({ ...me, permissions }, { status: response.status, headers: response.headers })
})
