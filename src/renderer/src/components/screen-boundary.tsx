import { Component, type ReactNode } from 'react'
import { EmptyState } from '@/components/feedback'
import { Button } from '@/components/ui/button'

/**
 * A faulty screen must not take the till down with it: the menu stays usable
 * and the cart, held above, is kept.
 */
export class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <EmptyState
        title="Cet écran a rencontré un problème"
        description="Rien n'est perdu : vos données et le panier en cours sont conservés. Réessayez ou ouvrez un autre écran."
        action={<Button onClick={() => this.setState({ failed: false })}>Réessayer</Button>}
      />
    )
  }
}
