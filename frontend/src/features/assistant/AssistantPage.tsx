import { useEffect } from 'react'
import { PageContainer } from '@/components/layout/PageContainer'
import { useMeQuery } from '@/features/authentication/meQuery'
import { useAssistantStore } from '@/stores/assistantStore'

/**
 * AI assistant `/assistant` (07-ai-assistant/frontend.md §3.1; BUS-04). Page shell (F4): the route guard (`assistant.use`)
 * and the transcript owner check; the chat itself is F5.
 */
export function AssistantPage() {
  const { data: me } = useMeQuery()
  const claim = useAssistantStore((state) => state.claim)

  useEffect(() => {
    if (me) claim(me.id)
  }, [me, claim])

  return (
    <PageContainer
      title="AI assistant"
      description="Ask about case volumes, trends, categories and audit activity. Answers are aggregate only and read-only."
    />
  )
}

export { AssistantPage as Component }
