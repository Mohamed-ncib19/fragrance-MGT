import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Discount } from '@shared/pricing'
import type { Cart } from '@shared/schemas'
import { newRef } from './shop'

export type CartLine = Cart['lines'][number]

interface CartState {
  cart: Cart
  /** Changes with the content: sending the same cart twice records one sale. */
  clientRef: string
  add: (variantId: number) => void
  setQuantity: (index: number, quantity: number) => void
  remove: (index: number) => void
  setDiscount: (index: number | 'total', discount: Discount | null) => void
  setCustomer: (customerId: number | null) => void
  /** One bottle of this line becomes the free one of the rule. */
  offer: (index: number, ruleId: number) => void
  clear: () => void
}

const EMPTY: Cart = { customerId: null, lines: [], discount: null }
const Context = createContext<CartState | null>(null)

/** Held above the screens: checking the stock does not lose the cart. */
export function CartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(() => ({ cart: EMPTY, clientRef: newRef() }))
  const update = (change: (cart: Cart) => Cart): void => setState(({ cart }) => ({ cart: change(cart), clientRef: newRef() }))
  const lines = (change: (lines: CartLine[]) => CartLine[]): void => update((cart) => ({ ...cart, lines: change(cart.lines) }))

  return (
    <Context.Provider
      value={{
        ...state,
        add: (variantId) =>
          lines((all) => {
            const index = all.findIndex((l) => l.variantId === variantId && l.rewardRuleId === null)
            if (index < 0) return [...all, { variantId, quantity: 1, discount: null, rewardRuleId: null }]
            return all.map((l, i) => (i === index ? { ...l, quantity: Math.min(999, l.quantity + 1) } : l))
          }),
        setQuantity: (index, quantity) => lines((all) => all.map((l, i) => (i === index ? { ...l, quantity } : l))),
        remove: (index) => lines((all) => all.filter((_, i) => i !== index)),
        setDiscount: (index, discount) =>
          update((cart) =>
            index === 'total' ? { ...cart, discount } : { ...cart, lines: cart.lines.map((l, i) => (i === index ? { ...l, discount } : l)) }
          ),
        // Free bottles belong to the customer who earned them.
        setCustomer: (customerId) =>
          update((cart) => ({ ...cart, customerId, lines: cart.lines.map((l) => ({ ...l, rewardRuleId: null })) })),
        offer: (index, rewardRuleId) =>
          lines((all) =>
            all.flatMap((l, i) => {
              if (i !== index) return [l]
              const free = { ...l, quantity: 1, discount: null, rewardRuleId }
              return l.quantity > 1 ? [{ ...l, quantity: l.quantity - 1 }, free] : [free]
            })
          ),
        clear: () => update(() => EMPTY)
      }}
    >
      {children}
    </Context.Provider>
  )
}

export function useCart(): CartState {
  const cart = useContext(Context)
  if (!cart) throw new Error('useCart requires a CartProvider')
  return cart
}
