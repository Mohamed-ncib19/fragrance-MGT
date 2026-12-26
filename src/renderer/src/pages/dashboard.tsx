import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CalendarDays, ShoppingBag, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatQuantity } from '@shared/quantity'
import { plural, useFormat } from '@/lib/format'
import { stockScreen } from '@/lib/navigation'
import { useUser } from '@/lib/session'
import { dashboardQuery } from '@/lib/shop'
import { TrendChart } from '@/components/charts'
import { EmptyState, ErrorState, ListSkeleton, Panel } from '@/components/feedback'
import { Delta, RankedBars, Stat } from '@/components/figures'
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
  return (
    <>
      <div data-guide="figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {!isToday && (
          <Stat
            icon={CalendarDays} label="Aujourd'hui" value={today.revenueMillimes === null ? plural(today.saleCount, 'vente') : money(today.revenueMillimes)}
            note={today.revenueMillimes === null ? undefined : plural(today.saleCount, 'vente')}
          />
        )}
        <Stat
          icon={ShoppingBag} label={label} value={sales.revenueMillimes === null ? plural(sales.saleCount, 'vente') : money(sales.revenueMillimes)}
          delta={sales.revenueMillimes === null ? <Delta now={sales.saleCount} before={sales.previousCount} /> : <Delta now={sales.revenueMillimes} before={sales.previousMillimes} />}
          note={sales.revenueMillimes === null ? undefined : plural(sales.saleCount, 'vente')}
        />
        {customers && <Stat icon={Users} label="Clients" value={String(customers.total)} note={customers.added > 0 ? `${customers.added} de plus sur la période` : undefined} />}
        {stock && (
          <Stat
            icon={AlertTriangle} label="Stock à surveiller" value={stock.watched === 0 ? 'Rien à signaler' : plural(stock.watched, 'article')}
            note={stock.watched > 0 && user.can('stock.view') ? <Link to={stock.items.some((i) => i.kind === 'perfume') ? stockScreen(user.can) : '/stock'} className="underline underline-offset-4">Voir le stock</Link> : undefined}
          />
        )}
      </div>
      {!!uncostedPerfumes && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-gold/40 bg-accent px-5 py-3.5 text-sm">
          <span className="min-w-64 flex-1">{plural(uncostedPerfumes, 'parfum')} sans coût : votre bénéfice ne peut pas être calculé en entier.</span>
          {user.can('products.view') && <Button size="sm" variant="outline" asChild><Link to="/parfums">Indiquer les coûts</Link></Button>}
        </p>
      )}
      <div className={trend ? 'grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]' : 'grid gap-6'}>
        {trend && (
          <Panel className="p-5">
            <h2 className={`${title} pb-3`}>Évolution des ventes</h2>
            <TrendChart points={trend} unit={unit} label={label} />
          </Panel>
        )}
        <Panel className="p-5">
          <h2 className={`${title} pb-4`}>Parfums les plus vendus</h2>
          {top.length === 0
            ? <p className="text-sm text-muted-foreground">Aucun parfum vendu sur cette période.</p>
            : <RankedBars rows={top.map((p) => ({ key: p.productId, label: p.name, value: p.bottles, text: plural(p.bottles, 'flacon') }))} />}
        </Panel>
      </div>
      {recent && (
        <Panel>
          <div className="flex items-center justify-between gap-4 border-b px-5 py-3">
            <h2 className={title}>Dernières ventes</h2>
            {recent.length > 0 && <Button variant="ghost" size="sm" asChild><Link to="/ventes">Voir tout</Link></Button>}
          </div>
          {recent.length === 0
            ? <EmptyState title="Aucune vente pour le moment" description="La première vente encaissée apparaîtra ici." />
            : <SalesTable sales={recent} withStatus />}
        </Panel>
      )}
      {stock && stock.items.length > 0 && (
        <Panel>
          <h2 className={`${title} border-b px-5 py-4`}>À réapprovisionner</h2>
          <ul className="divide-y">
            {stock.items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 px-5 py-3">
                <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                <span className="text-sm text-muted-foreground">{formatQuantity(item.quantityMilli, item.unit)}</span>
                <span className="w-28 text-right"><StockBadge status={item.status} /></span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  )
}
