import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { toQuery, type ReportParams } from '@/features/analytics/shared/useReportParams'
import { api, apiClient } from '@/services/api/client'
import { ApiError } from '@/services/api/errors'
import type { ReportCaseHistory, ReportCasePage } from '@/types/api'

/** A5 30 s, A6 always fresh; neither refetches on focus: each load by a `.pii` holder writes an audit row (§3.3, OQ 5). */
export const REPORT_LIST_STALE_TIME_MS = 30_000

type ListQuery = ReturnType<typeof toQuery>

export const reportKeys = {
  all: ['reports'] as const,
  cases: (q: ListQuery) => ['reports', 'cases', q] as const,
  case: (reference: string) => ['reports', 'case', reference] as const,
}

/** A5 (BUS-03.1/03.2, BUS-02.2): one page of the audit case list for the URL filters. */
export function useReportCases(params: ReportParams) {
  const q = toQuery('audit', params)
  return useQuery<ReportCasePage, ApiError>({
    queryKey: reportKeys.cases(q),
    queryFn: () => api.call(apiClient.GET('/api/v1/reports/cases', { params: { query: q } })),
    staleTime: REPORT_LIST_STALE_TIME_MS,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  })
}

/** A6 (BUS-03.2, BR-03): one case's lifecycle and history. A 404 is not retried. */
export function useReportCaseHistory(reference: string) {
  return useQuery<ReportCaseHistory, ApiError>({
    queryKey: reportKeys.case(reference),
    queryFn: () => api.call(apiClient.GET('/api/v1/reports/cases/{reference}', { params: { path: { reference } } })),
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  })
}
