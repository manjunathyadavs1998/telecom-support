import { useMutation } from '@tanstack/react-query'
import { OWN_FORBIDDEN_HANDLING } from '@/app/queryClient'
import { filenameFrom, saveFile } from '@/lib/download'
import { CORRELATION_HEADER, apiClient } from '@/services/api/client'
import { ApiError, toApiError } from '@/services/api/errors'
import type { CaseExportRequest } from '@/types/api'

export type ExportInput = { body: CaseExportRequest; signal: AbortSignal; fallbackName: string }

/**
 * A7 (05-business/frontend.md §3.5; BUS-03.3/03.4, XC-06): CSRF POST (01 middleware), no `Idempotency-Key` (backend §3.1: every
 * download is a new, audited disclosure), never retried. The CSV is read as a blob and saved with the server's filename. A body
 * that fails mid-stream (the server aborts the connection, review #2) is a status-0 error: no file is saved.
 */
export function useExportCases() {
  return useMutation<string, ApiError, ExportInput>({
    retry: false,
    meta: OWN_FORBIDDEN_HANDLING,
    mutationFn: async ({ body, signal, fallbackName }) => {
      const { data, error, response } = await apiClient.POST('/api/v1/reports/case-exports', { body, parseAs: 'blob', signal })
      if (!response.ok) throw toApiError(response, error)
      if (!(data instanceof Blob)) {
        throw new ApiError({ status: 0, problem: null, correlationId: response.headers.get(CORRELATION_HEADER) })
      }
      const filename = filenameFrom(response.headers.get('Content-Disposition'), fallbackName)
      signal.throwIfAborted()
      saveFile(data, filename)
      return filename
    },
  })
}
