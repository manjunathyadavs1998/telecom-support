import { dateRangeSchema } from '@/components/data/dateRangeSchema'
import { MAX_RANGE_DAYS, todayIst } from '@/lib/dateWindow'

/**
 * The Custom range of the report period (05-business/frontend.md §6), mirroring backend §3 so the server's 400 is only a
 * fallback: both dates required, `from ≤ to`, at most 366 days, `to` not after today (IST). Presets carry no dates
 * (`useReportParams` drops dates sent with a preset).
 */
export function customPeriodSchema(today: string = todayIst()) {
  return dateRangeSchema({ today, maxDays: MAX_RANGE_DAYS })
}

/** The well-formed category code of a filter (any active or inactive code; the server returns 400 for an unknown one). */
export const CATEGORY_CODE = /^[A-Z0-9_]{1,32}$/
