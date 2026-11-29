import { zodResolver } from '@hookform/resolvers/zod'
import { useId, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { IST_HINT } from '@/components/data/DateRangeFilter'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { defaultWindow, todayIst, type DateRange } from '@/lib/dateWindow'
import { PERIOD_OPTIONS } from '@/lib/reportText'
import type { ReportPeriodKind } from '@/types/api'
import { customPeriodSchema } from './reportFilterSchema'

export type PeriodValue = { period: ReportPeriodKind; from?: string; to?: string }

type PeriodPickerProps = {
  value: PeriodValue
  onApply: (value: PeriodValue) => void
  /** Text of CUSTOM without dates (the audit list's server default). */
  customDefaultHint?: string
}

/**
 * Report period (05-business/frontend.md §3.1 Period picker; BUS-01.3, XC-05): presets apply at once; Custom range shows date
 * inputs (IST hint) validated like backend §3 and applies with [Apply].
 */
export function PeriodPicker({ value, onApply, customDefaultHint }: PeriodPickerProps) {
  const id = useId()
  const [draft, setDraft] = useState<ReportPeriodKind>(value.period)
  const [synced, setSynced] = useState(value.period)
  if (synced !== value.period) {
    setSynced(value.period)
    setDraft(value.period)
  }
  const today = todayIst()
  const schema = useMemo(() => customPeriodSchema(today), [today])
  const values = useMemo(
    () => (value.period === 'CUSTOM' && value.from && value.to ? { from: value.from, to: value.to } : defaultWindow()),
    [value.period, value.from, value.to],
  )
  const form = useForm<DateRange>({ resolver: zodResolver(schema), values })

  function choose(next: string) {
    const period = next as ReportPeriodKind
    setDraft(period)
    if (period !== 'CUSTOM') onApply({ period })
  }

  const onSubmit = form.handleSubmit((range) => onApply({ period: 'CUSTOM', ...range }), () => undefined)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-period`}>Period</Label>
        <Select value={draft} onValueChange={choose}>
          <SelectTrigger id={`${id}-period`} className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PERIOD_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {draft === 'CUSTOM' ? (
        <Form {...form}>
          <form noValidate onSubmit={onSubmit} aria-label="Custom period" className="flex flex-col gap-2">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <FormField
                control={form.control}
                name="from"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>From</FormLabel>
                    <FormControl>
                      <Input type="date" max={today} className="sm:w-44" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="to"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>To</FormLabel>
                    <FormControl>
                      <Input type="date" max={today} className="sm:w-44" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" variant="outline" className="sm:mt-7">
                Apply
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              {IST_HINT}
              {customDefaultHint && !(value.from && value.to) ? ` · ${customDefaultHint}` : ''}
            </p>
          </form>
        </Form>
      ) : null}
    </div>
  )
}
