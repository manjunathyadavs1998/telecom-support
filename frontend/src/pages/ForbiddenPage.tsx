import { ShieldAlert } from 'lucide-react'
import { PageContainer } from '@/components/layout/PageContainer'
import { Panel } from '@/components/layout/Panel'
import { EmptyState } from '@/components/states/EmptyState'
import { LandingLink } from './LandingLink'

/**
 * 403 (frontend.md §3 System pages, XC-02): rendered at the requested URL (no redirect), and by a page whose query gets a 403.
 * `document.title` "Access denied · Telecom Support".
 */
export function ForbiddenPage() {
  return (
    <PageContainer title="Access denied">
      <Panel>
        <EmptyState icon={<ShieldAlert className="size-8" />} title="Access denied" description="You don't have access to this page." action={<LandingLink />} />
      </Panel>
    </PageContainer>
  )
}
