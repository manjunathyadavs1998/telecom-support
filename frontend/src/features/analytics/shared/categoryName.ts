import type { ReportCategory } from '@/types/api'

/** The name of a category code from A4 (a top level or a child); an inactive code reads as itself + "(inactive)". */
export function categoryName(categories: readonly ReportCategory[], code: string): string {
  for (const top of categories) {
    if (top.code === code) return `All of ${top.name}`
    const child = top.children.find((c) => c.code === code)
    if (child) return child.name
  }
  return `${code} (inactive)`
}

/** True when `code` is not an active category of A4 (backend review #1: inactive categories still count). */
export function isInactiveCategory(categories: readonly ReportCategory[], code: string): boolean {
  return categories.length > 0 && !categories.some((top) => top.code === code || top.children.some((c) => c.code === code))
}
