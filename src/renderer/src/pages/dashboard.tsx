import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { formatQuantity } from '@shared/quantity'
import { plural, useFormat } from '@/lib/format'
import { stockScreen } from '@/lib/navigation'
import { useUser } from '@/lib/session'
import { dashboardQuery } from '@/lib/shop'
import { TrendChart } from '@/components/charts'
import { EmptyState, ErrorState, ListSkeleton, Panel } from '@/components/feedback'
import { Delta, RankedBars, Stat, Stats } from '@/components/figures'
import type { usePeriod } from '@/components/period'
import { StockBadge } from '@/components/shop'
import { Button } from '@/components/ui/button'
import { SalesTable } from './shop/sales'

const title = 'text-lg font-semibold'

/** The boutique at a glance. Each part appears only for those who may see it. */
export function Dashboard({ period: { query, label } }: { period: ReturnType<typeof usePeriod> }) {
  const { money } = useFormat()
  const user = useUser()
  const dashboard = useQuery(dashboardQuery(query))
  if (dashboard.isPending) return <Panel><ListSkeleton rows={8} /></Panel>
  if (dashboard.isError) return <Panel><ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} /></Panel>
  const { unit, today, sales, trend, top, customers, stock, recent, uncostedPerfumes } = dashboard.data
  const isToday = query.preset === 'today'
  /** Without the right to see amounts, the number of sales is the figure. */
  const sold = (count: number, revenue: number | null): { value: string; note?: string } =>
    count === 0 && !revenue ? { value: 'Aucune vente' } : revenue === null ? { value: plural(count, 'vente') } : { value: money(revenue), note: plural(count, 'vente') }
  const hasList = !!trend || !!recent
  return (
    <>
      <Stats guide="figures">
        {!isToday && <Stat label="Aujourd'hui" {...sold(today.saleCount, today.revenueMillimes)} />}
        <Stat
          label={label} {...sold(sales.saleCount, sales.revenueMillimes)}
          delta={sales.revenueMillimes === null ? <Delta now={sales.saleCount} before={sales.previousCount} /> : <Delta now={sales.revenueMillimes} before={sales.previousMillimes} />}
        />
        {customers && <Stat label="Clients" value={String(customers.total)} note={customers.added > 0 ? `${customers.added} de plus sur la période` : undefined} />}
      </Stats>
      {!!uncostedPerfumes && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-gold/40 bg-accent px-5 py-3.5 text-sm">
          <span className="min-w-64 flex-1">{plural(uncostedPerfumes, 'parfum')} sans coût : votre bénéfice ne peut pas être calculé en entier.</span>
          {user.can('products.view') && <Button size="sm" variant="outline" asChild><Link to="/parfums">Indiquer les coûts</Link></Button>}
        </p>
      )}
      <div className={hasList ? 'grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]' : 'grid gap-5'}>
        {hasList && (
          <div className="grid min-w-0 gap-5">
            {trend && (
              <Panel className="p-5">
                <h2 className={`${title} pb-3`}>Évolution des ventes</h2>
                <TrendChart points={trend} unit={unit} label={label} />
              </Panel>
            )}
            {recent && (
              <Panel>
                <div className="flex items-center justify-between gap-4 border-b px-5 py-2.5">
                  <h2 className={title}>Dernières ventes</h2>
                  {recent.length > 0 && <Button variant="ghost" size="sm" asChild><Link to="/ventes">Voir tout</Link></Button>}
                </div>
                {recent.length === 0
                  ? <EmptyState title="Aucune vente pour le moment" description="La première vente encaissée apparaîtra ici." />
                  : <SalesTable sales={recent} />}
              </Panel>
            )}
          </div>
        )}
        <div className="grid min-w-0 gap-5">
          {/* What needs doing comes before what is only good to know. */}
          {stock && stock.items.length > 0 && (
            <Panel>
              <div className="flex items-center justify-between gap-4 border-b px-5 py-2.5">
                <h2 className={title}>À réapprovisionner</h2>
                {user.can('stock.view') && (
                  <Button variant="ghost" size="sm" asChild>
                    <Link to={stock.items.some((i) => i.kind === 'perfume') ? stockScreen(user.can) : '/stock'}>Voir le stock</Link>
                  </Button>
                )}
              </div>
              <ul className="divide-y">
                {stock.items.map((item) => (
                  <li key={item.id} className="flex items-center gap-4 px-5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{item.name}</p>
                      <p className="text-sm text-muted-foreground">{formatQuantity(item.quantityMilli, item.unit)}</p>
                    </div>
                    <StockBadge status={item.status} />
                  </li>
                ))}
              </ul>
              {stock.watched > stock.items.length && <p className="border-t px-5 py-2.5 text-sm text-muted-foreground">{plural(stock.watched - stock.items.length, 'autre article', 'autres articles')} à surveiller</p>}
            </Panel>
          )}
          <Panel className="p-5">
            <h2 className={`${title} pb-4`}>Parfums les plus vendus</h2>
            {top.length === 0
              ? <p className="text-sm text-muted-foreground">Aucun parfum vendu sur cette période.</p>
              : <RankedBars rows={top.map((p) => ({ key: p.productId, label: p.name, value: p.bottles, text: plural(p.bottles, 'flacon') }))} />}
          </Panel>
        </div>
      </div>
    </>
  )
}
