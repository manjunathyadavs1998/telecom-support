import { useId, useState, type ReactNode } from 'react'
import { Panel } from '@/components/layout/Panel'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

type ChartPanelProps = {
  title: string
  /** The figure caption: a one-sentence summary of what the chart shows (NFR-A11Y). */
  summary: string
  chart: ReactNode
  table: ReactNode
  /** Loading, empty or error content shown instead of the tabs. */
  state?: ReactNode
  className?: string
}

/**
 * A chart with its accessible alternative (05-business/frontend.md §3.1 Accessible alternative): `Tabs` "Chart | Table"; the
 * chart svg is hidden from assistive technology, the `figcaption` summarises it and the table carries every value.
 */
export function ChartPanel({ title, summary, chart, table, state, className }: ChartPanelProps) {
  const id = useId()
  const [tab, setTab] = useState('chart')
  return (
    <Panel title={title} className={className}>
      {state ?? (
        <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-3">
          <TabsList aria-label={`${title}: view`} className="self-start">
            <TabsTrigger value="chart">Chart</TabsTrigger>
            <TabsTrigger value="table">Table</TabsTrigger>
          </TabsList>
          <TabsContent value="chart">
            <figure aria-labelledby={`${id}-caption`} className="flex flex-col gap-2">
              <div aria-hidden="true" className="h-64 w-full">
                {chart}
              </div>
              <figcaption id={`${id}-caption`} className="text-sm text-muted-foreground">
                {summary}
              </figcaption>
            </figure>
          </TabsContent>
          <TabsContent value="table">{table}</TabsContent>
        </Tabs>
      )}
    </Panel>
  )
}
