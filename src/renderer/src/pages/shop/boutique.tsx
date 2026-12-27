import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { Link } from 'react-router-dom'
import { nameKey } from '@shared/text'
import type { ProductSummary, StockStatus } from '@shared/types'
import { plural, useFormat, volume } from '@/lib/format'
import { useUser } from '@/lib/session'
import { productsQuery, stockQuery } from '@/lib/shop'
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from '@/components/feedback'
import { Views } from '@/components/figures'
import { PerfumeImage, SearchInput } from '@/components/shop'
import { StockDialog } from '@/components/stock-dialog'
import { Button } from '@/components/ui/button'

const STOCK: Record<StockStatus, { label: string; tone: string }> = {
  ok: { label: 'En stock', tone: 'bg-success/10 text-success' },
  low: { label: 'Stock faible', tone: 'bg-warning/12 text-warning' },
  out: { label: 'Épuisé', tone: 'bg-destructive/10 text-destructive' }
}

/** The shop at a glance: the cards of the point of sale, with what is left in front. */
export function BoutiquePage() {
  const { can } = useUser()
  const canMove = can('stock.view') && (can('stock.create') || can('stock.adjust'))
  const products = useQuery(productsQuery)
  const stock = useQuery({ ...stockQuery, enabled: canMove })
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'all' | StockStatus>('all')
  const [movingId, setMovingId] = useState<number | null>(null)

  const onSale = products.data?.filter((p) => p.isActive)
  const count = (status: StockStatus): number => onSale?.filter((p) => p.status === status).length ?? 0
  const [low, out] = [count('low'), count('out')]
  // What was refilled leaves its filter: an empty one would look like an empty shop.
  const shownView = view !== 'all' && count(view) === 0 ? 'all' : view
  const shown = onSale?.filter(
    (p) => (shownView === 'all' || p.status === shownView) && nameKey(`${p.name} ${p.code} ${p.brand} ${p.category}`).includes(nameKey(search))
  )
  const moving = movingId === null ? undefined : stock.data?.find((item) => item.productId === movingId)
  return (
    <>
      <PageHeader title="Boutique" description="Ce qui reste de chaque parfum, et combien de flacons vous pouvez encore vendre dans chaque volume." />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <SearchInput value={search} onChange={setSearch} label="Rechercher un parfum" placeholder="Nom, code, marque ou catégorie" />
        {low + out > 0 && (
          <Views
            label="Stock" value={shownView} onChange={setView}
            options={[
              { value: 'all', label: `Tous (${onSale?.length ?? 0})` },
              ...(low > 0 ? [{ value: 'low' as const, label: `Stock faible (${low})` }] : []),
              ...(out > 0 ? [{ value: 'out' as const, label: `Épuisés (${out})` }] : [])
            ]}
          />
        )}
      </div>
      {products.isPending && <ListSkeleton rows={8} />}
      {products.isError && <ErrorState error={products.error} onRetry={() => void products.refetch()} />}
      {onSale?.length === 0 && (
        <EmptyState
          title="Aucun parfum en vente" description="Chaque parfum que vous vendez apparaîtra ici, avec ce qu'il en reste."
          action={can('products.manage') && <Button asChild><Link to="/parfums?nouveau">Ajouter un parfum</Link></Button>}
        />
      )}
      {!!onSale?.length && shown?.length === 0 && <EmptyState title="Aucun parfum trouvé" description="Essayez une partie du nom, le code ou la marque." />}
      {shown && shown.length > 0 && (
        <ul data-guide="boutique" className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
          {shown.map((product) => (
            <PerfumeCard key={product.id} product={product} {...(canMove && { onMove: () => setMovingId(product.id) })} />
          ))}
        </ul>
      )}
      {moving && <StockDialog key={moving.id} item={moving} onClose={() => setMovingId(null)} />}
    </>
  )
}

function PerfumeCard({ product, onMove }: { product: ProductSummary; onMove?: () => void }) {
  const { money } = useFormat()
  const { label, tone } = STOCK[product.status]
  return (
    <li aria-label={product.name} className="flex flex-col rounded-xl border bg-card p-3">
      <PerfumeImage imageId={product.imageId} className={cn('h-28 w-full', product.status === 'out' && 'opacity-50')} />
      <p className="mt-2.5 truncate font-medium" title={product.name}>{product.name}</p>
      <p className="truncate text-xs text-muted-foreground">{[product.brand, product.category].filter(Boolean).join(', ') || product.code}</p>
      <p className={cn('mt-2.5 flex items-baseline justify-between gap-2 rounded-lg px-2.5 py-1.5', tone)}>
        <span className="text-lg leading-tight font-semibold">{volume(product.stockMilli)}</span>
        <span className="text-xs font-medium">{label}</span>
      </p>
      {product.prices.length === 0
        ? <p className="mt-2.5 text-sm text-warning">Aucun prix : il ne peut pas encore être vendu.</p>
        : (
          <ul className="mt-1.5 grid gap-1.5">
            {product.prices.map((price) => (
              <li key={price.variantId} className={cn('flex h-9 items-center justify-between gap-2 rounded-lg border px-2.5 text-sm', price.available === 0 ? 'border-dashed text-muted-foreground' : 'bg-muted/60')}>
                <span className="flex items-baseline gap-2">
                  {volume(price.volumeMilli)}
                  {price.available > 0 && <span className="text-xs text-muted-foreground">{plural(price.available, 'flacon')}</span>}
                </span>
                <span className={price.available === 0 ? undefined : 'font-semibold'}>{price.available === 0 ? 'Épuisé' : money(price.priceMillimes)}</span>
              </li>
            ))}
          </ul>
        )}
      {onMove && (
        <div className="mt-auto pt-2.5">
          <Button variant="ghost" size="sm" className="w-full text-muted-foreground" aria-label={`Changer le stock de ${product.name}`} onClick={onMove}>Changer le stock</Button>
        </div>
      )}
    </li>
  )
}
