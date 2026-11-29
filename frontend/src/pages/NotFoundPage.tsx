import { Compass } from 'lucide-react'
import { PageContainer } from '@/components/layout/PageContainer'
import { Panel } from '@/components/layout/Panel'
import { EmptyState } from '@/components/states/EmptyState'
import { LandingLink } from './LandingLink'

/** 404 (frontend.md §3 System pages): always inside the shell; signed-out users are sent to login first (§2 guard order). */
export function NotFoundPage() {
  return (
    <PageContainer title="Page not found">
      <Panel>
        <EmptyState icon={<Compass className="size-8" />} title="Page not found" description="The page you asked for doesn't exist." action={<LandingLink />} />
      </Panel>
    </PageContainer>
  )
}
