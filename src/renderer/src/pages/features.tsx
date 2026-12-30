import { useMutation } from '@tanstack/react-query'
import { cn } from 'cn'
import { Banknote, Boxes, ChartColumn, Contact, Gift, Store, Wallet, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { FEATURE_LABELS, FEATURES, type FeatureKey } from '@shared/features'
import { api, call, errorMessage } from '@/lib/api'
import { useCart } from '@/lib/cart'
import { queryClient, useUser } from '@/lib/session'
import { PageHeader, Panel } from '@/components/feedback'
import { Switch } from '@/components/ui/switch'

const ICONS: Record<FeatureKey, LucideIcon> = {
  boutique: Store, supplies: Boxes, customers: Contact, loyalty: Gift, cash: Banknote, finance: Wallet, reports: ChartColumn
}

/** What the boutique uses. The menu beside follows at once. */
export function FeaturesPage() {
  const { has } = useUser()
  const { cart, setCustomer } = useCart()
  const change = useMutation({
    mutationFn: (input: { feature: FeatureKey; enabled: boolean }) => call(api.settings.setFeature(input)),
    onSuccess: async (_done, { feature, enabled }) => {
      // The sale being prepared must not keep a customer nobody could take off it.
      if (!enabled && feature === 'customers' && cart.customerId !== null) setCustomer(null)
      await queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'app-state' })
      toast.success(`${FEATURE_LABELS[feature]} : ${enabled ? 'activé' : 'désactivé'}`)
    },
    onError: (error) => toast.error(errorMessage(error), { duration: 10_000 })
  })
  return (
    <>
      <PageHeader
        title="Fonctions" description="Gardez seulement ce qui vous sert. Rien n'est effacé : une fonction réactivée retrouve ses données."
      />
      <Panel guide="features">
        <ul className="divide-y">
          {FEATURES.map((feature) => {
            const { key, label, text, off } = feature
            const Icon = ICONS[key]
            const missing = 'needs' in feature && !has(feature.needs) ? feature.needs : null
            const isOn = has(key)
            return (
              <li key={key}>
                <label className={cn('flex items-center gap-4 px-5 py-4', missing ? 'opacity-60' : 'cursor-pointer hover:bg-accent/40')}>
                  <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl transition-colors', isOn ? 'bg-sidebar text-gold' : 'bg-muted text-muted-foreground')}><Icon className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{label}</span>
                    <span className="block text-sm text-muted-foreground">{missing ? `Activez d'abord « ${FEATURE_LABELS[missing]} ».` : isOn ? text : off}</span>
                  </span>
                  <Switch
                    aria-label={label} checked={isOn} disabled={change.isPending || missing !== null}
                    onCheckedChange={(enabled) => change.mutate({ feature: key, enabled })}
                  />
                </label>
              </li>
            )
          })}
        </ul>
        <p className="border-t px-5 py-4 text-sm text-muted-foreground">
          L'accueil, la vente, les ventes passées, les parfums et leur stock, et les réglages sont toujours là.
        </p>
      </Panel>
    </>
  )
}
