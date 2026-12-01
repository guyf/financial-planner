// Spending that comes from what a household says it spends, for use before any transactions exist.
import type { CategoryType } from './types.ts'

/** The yearly total of the monthly budgets for day-to-day spending. Capital spending is left out, as elsewhere. */
export function plannedAnnualPence(
  categoryTypes: readonly CategoryType[],
  budgetsPence: Readonly<Record<string, number>>,
): number {
  return categoryTypes
    .filter((type) => !type.isCapital && type.budgeted)
    .reduce((total, type) => total + (budgetsPence[type.code] ?? 0) * 12, 0)
}
