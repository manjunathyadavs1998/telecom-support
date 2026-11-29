import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api, apiClient } from '@/services/api/client'
import type { ApiError } from '@/services/api/errors'
import type { CaseDistribution, CaseMetricsSummary, CaseTrend, ReportCategory } from '@/types/api'
import { toQuery, type ReportParams } from '../shared/useReportParams'

/** Analytics data is refetched on focus after 60 s (05-business/frontend.md §5); categories change rarely. */
export const ANALYTICS_STALE_TIME_MS = 60_000
const CATEGORIES_STALE_TIME_MS = 10 * 60_000

type AnalyticsQuery = ReturnType<typeof toQuery>

/** Query keys (§5): `q` is the normalised A1–A3 query, so equal filters share one cache entry. */
export const analyticsKeys = {
  all: ['analytics'] as const,
  summary: (q: AnalyticsQuery) => ['analytics', 'summary', q] as const,
  trend: (q: AnalyticsQuery) => ['analytics', 'trend', q] as const,
  distribution: (q: AnalyticsQuery) => ['analytics', 'distribution', q] as const,
  categories: ['analytics', 'categories'] as const,
}

/** A1 (BUS-01.1/01.3/01.4): six counts + meta for the period, filters and the caller's scope. */
export function useCaseSummary(params: ReportParams) {
  const q = toQuery('analytics', params)
  return useQuery<CaseMetricsSummary, ApiError>({
    queryKey: analyticsKeys.summary(q),
    queryFn: () => api.call(apiClient.GET('/api/v1/analytics/case-summary', { params: { query: q } })),
    staleTime: ANALYTICS_STALE_TIME_MS,
    placeholderData: keepPreviousData,
  })
}

/** A2 (BUS-01.2): one bucket per IST day. */
export function useCaseTrend(params: ReportParams) {
  const q = toQuery('analytics', params)
  return useQuery<CaseTrend, ApiError>({
    queryKey: analyticsKeys.trend(q),
    queryFn: () => api.call(apiClient.GET('/api/v1/analytics/case-trend', { params: { query: q } })),
    staleTime: ANALYTICS_STALE_TIME_MS,
    placeholderData: keepPreviousData,
  })
}

/** A3 (BUS-02.1/02.3): created per leaf category × severity, codes and counts only. */
export function useCaseDistribution(params: ReportParams) {
  const q = toQuery('analytics', params)
  return useQuery<CaseDistribution, ApiError>({
    queryKey: analyticsKeys.distribution(q),
    queryFn: () => api.call(apiClient.GET('/api/v1/analytics/case-distribution', { params: { query: q } })),
    staleTime: ANALYTICS_STALE_TIME_MS,
    placeholderData: keepPreviousData,
  })
}

/** A4: active categories, top levels with their children (filter options, distribution order). */
export function useReportCategories() {
  return useQuery<ReportCategory[], ApiError>({
    queryKey: analyticsKeys.categories,
    queryFn: () => api.call(apiClient.GET('/api/v1/analytics/case-categories')),
    staleTime: CATEGORIES_STALE_TIME_MS,
  })
}
