import { queryOptions } from '@tanstack/react-query'
import { api, call } from '@/lib/api'
import { queryClient } from '@/lib/session'

export const sizesQuery = queryOptions({ queryKey: ['sizes'], queryFn: () => call(api.sizes.list()) })
export const productsQuery = queryOptions({ queryKey: ['products'], queryFn: () => call(api.products.list()) })
export const stockQuery = queryOptions({ queryKey: ['stock'], queryFn: () => call(api.stock.items()) })
export const suppliersQuery = queryOptions({ queryKey: ['suppliers'], queryFn: () => call(api.suppliers.list()) })
export const customersQuery = queryOptions({ queryKey: ['customers'], queryFn: () => call(api.customers.list()) })
export const rulesQuery = queryOptions({ queryKey: ['loyalty-rules'], queryFn: () => call(api.loyalty.rules()) })
export const catalogQuery = queryOptions({ queryKey: ['catalog'], queryFn: () => call(api.sales.catalog()) })

/** A sale touches stock, customers and loyalty: read all of it again. */
export const refreshShop = (): void => {
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) => !['app-state', 'session', 'settings', 'users', 'roles'].includes(String(queryKey[0]))
  })
}

export const newRef = (): string => crypto.randomUUID()
