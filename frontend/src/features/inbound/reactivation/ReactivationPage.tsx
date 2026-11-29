import { Panel } from '@/components/layout/Panel'
import { Can } from '@/permissions/Can'
import { useVerifiedCustomer } from '../workspace/queries'
import { EligibilityPanel } from './EligibilityPanel'
import { ReactivationForm } from './ReactivationForm'
import { ReactivationHistory } from './ReactivationHistory'

/**
 * Reactivation `…/reactivation` (03-inbound/frontend.md §3.9; INB-04): eligibility and the request for reactivation approvers
 * (`service.reactivate`), history for every inbound agent.
 */
export function ReactivationPage() {
  const { customerId, verified } = useVerifiedCustomer()
  return (
    <div className="flex flex-col gap-6">
      <Panel title="Temporary restoration">
        <Can
          allOf={['service.reactivate']}
          fallback={<p className="text-muted-foreground">Only reactivation approvers can restore service</p>}
        >
          <EligibilityPanel
            customerId={customerId}
            enabled={verified}
            renderForm={(eligibility, onNotice) => (
              <ReactivationForm customerId={customerId} eligibility={eligibility} onNotice={onNotice} />
            )}
          />
        </Can>
      </Panel>
      <Panel title="History">
        <ReactivationHistory customerId={customerId} enabled={verified} />
      </Panel>
    </div>
  )
}

export { ReactivationPage as Component }
