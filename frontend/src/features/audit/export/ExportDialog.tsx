import { useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { statusLabel } from '@/components/data/statusLabel'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { toExportBody, type ReportParams } from '@/features/analytics/shared/useReportParams'
import { caseTypeText } from '@/lib/outboundText'
import { metricWhichText, periodText } from '@/lib/reportText'
import { useSubmitGuard } from '@/services/api/idempotency'
import { ApiError, GENERIC_ERROR_MESSAGE } from '@/services/api/errors'
import type { ReportCasePage, ReportProblem } from '@/types/api'
import { useExportCases } from './useExportCases'

type ExportDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The applied (URL) filters; unapplied input is never exported. */
  params: ReportParams
  /** The last A5 page: its echo and total describe the export. */
  page: ReportCasePage
  canExportPii: boolean
  /** Epoch ms until which a 429 blocks exporting (held by `AuditPage`). */
  retryUntil: number | null
  onRateLimited: (until: number | null) => void
}

type Step = 'options' | 'confirm'

function countdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** The §3.5 result table as text. */
function problemText(error: ApiError, includePii: boolean): string {
  if (error.status === 0) return 'The download was interrupted and no file was saved. Try again.'
  if (error.status === 400) return `These filters can't be exported: ${error.message}`
  if (error.status === 403) return includePii ? "You can't export customer details." : "You don't have permission to export."
  if (error.status === 422) {
    const problem = error.problem as ReportProblem | null
    if (problem?.reason === 'export_too_large') {
      return `This export has ${Number(problem.rowCount ?? 0).toLocaleString('en-IN')} rows; the limit is ${Number(problem.maxRows ?? 0).toLocaleString('en-IN')}. Narrow the period or filters and try again.`
    }
  }
  return GENERIC_ERROR_MESSAGE
}

/**
 * Export dialog (05-business/frontend.md §3.5; BUS-03.3/03.4, XC-06, §14 #11): options (+ "Include customer details" only for
 * `.pii` holders), a confirm step only when that is ticked (OQ 3), a running state with Cancel (aborts), and the A7 results.
 */
export function ExportDialog({ open, onOpenChange, params, page, canExportPii, retryUntil, onRateLimited }: ExportDialogProps) {
  const id = useId()
  const [step, setStep] = useState<Step>('options')
  const [includePii, setIncludePii] = useState(false)
  const [problem, setProblem] = useState<{ text: string; correlationId: string | null } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const abort = useRef<AbortController | null>(null)
  const guard = useSubmitGuard()
  const exportCases = useExportCases()

  const blockedMs = retryUntil ? retryUntil - now : 0
  const blocked = blockedMs > 0

  useEffect(() => {
    if (!retryUntil) return
    const timer = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t >= retryUntil) {
        clearInterval(timer)
        onRateLimited(null)
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [retryUntil, onRateLimited])

  function reset() {
    setStep('options')
    setIncludePii(false)
    setProblem(null)
  }

  function close(next: boolean) {
    if (!next) {
      abort.current?.abort()
      reset()
    }
    onOpenChange(next)
  }

  async function run() {
    setProblem(null)
    await guard.run(async () => {
      // created inside the guard, so a second click never replaces the running request's controller (review M5)
      const controller = new AbortController()
      abort.current = controller
      try {
        const filename = await exportCases.mutateAsync({
          body: toExportBody(params, canExportPii && includePii),
          signal: controller.signal,
          fallbackName: `cases_${page.filters.from}_${page.filters.to}.csv`,
        })
        toast.success(`Downloaded ${filename}`)
        close(false)
      } catch (error) {
        if (controller.signal.aborted) return
        const apiError = error instanceof ApiError ? error : new ApiError({ status: 0, problem: null, correlationId: null })
        if (apiError.status === 429) {
          const until = Date.now() + (apiError.retryAfterSec ?? 60) * 1000
          setNow(Date.now())
          onRateLimited(until)
          setProblem(null)
        } else {
          setProblem({ text: problemText(apiError, includePii), correlationId: apiError.correlationId })
        }
        setStep('options')
      }
    })
  }

  const running = guard.busy
  const f = page.filters
  const filterSummary = [
    `${metricWhichText(f.metric)}, ${periodText(f)} (IST)`,
    f.categoryCode ? `category ${f.categoryCode}` : null,
    f.severity?.length ? `severity ${f.severity.map((s) => statusLabel({ kind: 'severity', value: s })).join(', ')}` : null,
    f.caseType ? `type ${caseTypeText(f.caseType)}` : null,
    f.status?.length ? `status ${f.status.map((s) => statusLabel({ kind: 'caseInternal', value: s })).join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const rows = page.totalItems.toLocaleString('en-IN')

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent aria-busy={running}>
        <DialogHeader>
          <DialogTitle>{step === 'confirm' ? 'Export customer details?' : 'Export cases as CSV'}</DialogTitle>
          <DialogDescription>
            {step === 'confirm'
              ? 'This file will contain customer details. Store it securely and delete it when you no longer need it.'
              : 'The CSV includes cases matching the applied filters.'}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid gap-2 rounded-lg border border-line bg-surface-2 p-3 text-sm">
          <div><dt className="font-medium">Applied filters</dt><dd>{filterSummary}</dd></div>
          <div className="flex gap-2"><dt className="font-medium">Estimated rows</dt><dd>{rows}</dd></div>
        </dl>

        {step === 'options' ? (
          <div className="flex flex-col gap-3">
            {canExportPii ? (
              <div className="flex items-start gap-2">
                <Checkbox id={`${id}-pii`} checked={includePii} onCheckedChange={(on) => setIncludePii(on === true)} disabled={running} />
                <Label htmlFor={`${id}-pii`} className="leading-snug">
                  Include customer details (customer ref, name, account ref, full mobile number)
                </Label>
              </div>
            ) : null}
            <p className="text-sm text-muted-foreground">Exports are logged with your name, the time, the filters and the file type.</p>
          </div>
        ) : null}

        {/* announced once; the ticking countdown is not a live region (review) */}
        <p aria-live="polite" className="sr-only">
          {blocked ? 'Export limit reached.' : (problem?.text ?? '')}
        </p>
        {blocked ? (
          <Alert variant="destructive" className="block">
            Export limit reached. Try again in {countdown(blockedMs)}.
          </Alert>
        ) : problem ? (
          <Alert variant="destructive" className="block">
            <p>{problem.text}</p>
            {problem.correlationId ? <p className="mt-1 text-xs">Reference: {problem.correlationId}</p> : null}
          </Alert>
        ) : null}

        <DialogFooter>
          {step === 'confirm' ? (
            <>
              <Button type="button" variant="outline" onClick={() => close(false)}>
                {running ? 'Cancel export' : 'Cancel'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setStep('options')} disabled={running}>
                Back
              </Button>
              <Button type="button" onClick={() => void run()} disabled={running || blocked} aria-busy={running}>
                {running ? 'Preparing file…' : 'Export with customer details'}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => close(false)}>
                {running ? 'Cancel export' : 'Cancel'}
              </Button>
              {includePii ? (
                <Button type="button" onClick={() => setStep('confirm')} disabled={running || blocked}>
                  Continue
                </Button>
              ) : (
                <Button type="button" onClick={() => void run()} disabled={running || blocked} aria-busy={running}>
                  {running ? 'Preparing file…' : 'Export CSV'}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
