import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import type { PeriodQuery } from '@shared/schemas'
import { api, call } from '@/lib/api'
import { queryClient } from '@/lib/session'

export const sizesQuery = queryOptions({ queryKey: ['sizes'], queryFn: () => call(api.sizes.list()) })
export const productsQuery = queryOptions({ queryKey: ['products'], queryFn: () => call(api.products.list()) })
export const stockQuery = queryOptions({ queryKey: ['stock'], queryFn: () => call(api.stock.items()) })
export const suppliersQuery = queryOptions({ queryKey: ['suppliers'], queryFn: () => call(api.suppliers.list()) })
export const customersQuery = queryOptions({ queryKey: ['customers'], queryFn: () => call(api.customers.list()) })
export const rulesQuery = queryOptions({ queryKey: ['loyalty-rules'], queryFn: () => call(api.loyalty.rules()) })
export const catalogQuery = queryOptions({ queryKey: ['catalog'], queryFn: () => call(api.sales.catalog()) })

export const cashQuery = queryOptions({ queryKey: ['cash'], queryFn: () => call(api.cash.state()) })
/** Changing the period keeps the previous figures on screen until the new ones are there. */
export const financeQuery = (query: PeriodQuery) =>
  queryOptions({ queryKey: ['finance', query], queryFn: () => call(api.finance.summary(query)), placeholderData: keepPreviousData })
export const expensesQuery = (query: PeriodQuery) =>
  queryOptions({ queryKey: ['expenses', query], queryFn: () => call(api.expenses.list(query)), placeholderData: keepPreviousData })
export const dashboardQuery = (query: PeriodQuery) =>
  queryOptions({ queryKey: ['dashboard', query], queryFn: () => call(api.dashboard.get(query)), placeholderData: keepPreviousData })
export const reportQuery = (query: PeriodQuery) =>
  queryOptions({ queryKey: ['report', query], queryFn: () => call(api.reports.get(query)), placeholderData: keepPreviousData })

/** A sale touches stock, customers and loyalty: read all of it again. */
export const refreshShop = (): void => {
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) => !['app-state', 'session', 'settings', 'users', 'roles'].includes(String(queryKey[0]))
  })
}

export const newRef = (): string => crypto.randomUUID()
