import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Download, Repeat2, ShoppingBag, SprayCan, TrendingUp, UserPlus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { formatQuantity } from '@shared/quantity'
import type { PeriodQuery } from '@shared/schemas'
import type { CustomerFigures, Report } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { plural, useFormat } from '@/lib/format'
import { KIND_LABELS } from '@/lib/labels'
import { useUser } from '@/lib/session'
import { reportQuery } from '@/lib/shop'
import { RevenueBars, SizeShare } from '@/components/charts'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { Delta, Stat, Views } from '@/components/figures'
import { usePeriod } from '@/components/period'
import { PerfumeImage, StockBadge } from '@/components/shop'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const VIEWS = [
  { value: 'sales', label: 'Ventes' }, { value: 'products', label: 'Parfums' }, { value: 'customers', label: 'Clients' }, { value: 'stock', label: 'Stock' }
] as const

export function ReportsPage() {
  const { query, picker } = usePeriod()
  const { day } = useFormat()
  const { has } = useUser()
  const [view, setView] = useState<(typeof VIEWS)[number]['value']>('sales')
  const report = useQuery(reportQuery(query))
  const period = report.data?.period
  return (
    <>
      <PageHeader
        title="Rapports"
        description={!period ? 'Les chiffres de la boutique sur une période.' : period.from === period.to ? `Le ${day(period.from)}, comparé au ${day(period.previous.from)}.` : `Du ${day(period.from)} au ${day(period.to)}, comparé à la période du ${day(period.previous.from)} au ${day(period.previous.to)}.`}
        actions={<ExportMenu query={query} />}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div data-guide="report-tabs"><Views label="Rapport" value={view} options={VIEWS.filter(({ value }) => value !== 'customers' || has('customers'))} onChange={setView} /></div>
        <div className="flex flex-wrap items-center gap-2">{picker}</div>
      </div>
      {report.isPending && <Panel><ListSkeleton rows={8} /></Panel>}
      {report.isError && <Panel><ErrorState error={report.error} onRetry={() => void report.refetch()} /></Panel>}
      {report.data && view === 'sales' && <Sales report={report.data} />}
      {report.data && view === 'products' && <Products report={report.data} />}
      {report.data?.customers && view === 'customers' && <Customers figures={report.data.customers} />}
      {report.data && view === 'stock' && <Stock report={report.data} />}
    </>
  )
}

function ExportMenu({ query }: { query: PeriodQuery }) {
  const open = (): void => {
    call(api.reports.openLast()).catch((error: unknown) => toast.error(errorMessage(error)))
  }
  const save = useMutation({
    mutationFn: (format: 'pdf' | 'xlsx') => call(api.reports.export({ ...query, format })),
    onSuccess: (file) => {
      if (file) toast.success(`${file.name} enregistré`, { action: { label: 'Ouvrir', onClick: open }, duration: 10_000 })
    },
    onError: (error) => toast.error(errorMessage(error))
  })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button data-guide="report-export" variant="outline" disabled={save.isPending}><Download />{save.isPending ? 'Préparation…' : 'Exporter'}</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={() => save.mutate('pdf')}>PDF, à imprimer ou envoyer</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => save.mutate('xlsx')}>Excel, pour vos calculs</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const average = (sales: Report['sales']): number | null => (sales.saleCount > 0 ? Math.round(sales.revenueMillimes / sales.saleCount) : null)

function Sales({ report }: { report: Report }) {
  const { money } = useFormat()
  const { sales, previousSales: before } = report
  const basket = average(sales)
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        <Stat icon={TrendingUp} label="Chiffre d'affaires" value={money(sales.revenueMillimes)} delta={<Delta now={sales.revenueMillimes} before={before.revenueMillimes} />} note={report.hasVat ? 'TVA comprise' : undefined} />
        <Stat icon={ShoppingBag} label="Ventes" value={String(sales.saleCount)} delta={<Delta now={sales.saleCount} before={before.saleCount} />} note={plural(sales.bottles, 'flacon')} />
        <Stat icon={SprayCan} label="Vente moyenne" value={basket === null ? '—' : money(basket)} delta={<Delta now={basket} before={average(before)} />} />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <RevenueBars report={report} />
        <Panel>
          <h2 className="px-5 pt-4 pb-4 text-lg font-semibold">Volumes vendus</h2>
          <SizeShare sizes={report.bySize} />
        </Panel>
      </div>
    </>
  )
}

function Products({ report }: { report: Report }) {
  const { money } = useFormat()
  const { products, seesProfits } = report
  if (products.length === 0) return <Panel><EmptyState title="Aucun parfum pour le moment" description="Ajoutez vos parfums pour suivre leurs ventes." /></Panel>
  return (
    <Panel>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-5">Parfum</TableHead>
            <TableHead className="text-right">Flacons</TableHead>
            <TableHead className="pr-5 text-right">Chiffre d'affaires</TableHead>
            {seesProfits && <TableHead className="pr-5 text-right">Marge</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {products.map((p) => (
            <TableRow key={p.productId} className={p.bottles === 0 && p.revenueMillimes === 0 ? 'text-muted-foreground' : ''}>
              <TableCell className="py-2.5 pl-5">
                <span className="flex items-center gap-3">
                  <PerfumeImage imageId={p.imageId} className="size-9" />
                  <span><span className="block font-medium">{p.name}</span><span className="block text-xs text-muted-foreground">{p.code}{!p.isActive && ', retiré de la vente'}</span></span>
                </span>
              </TableCell>
              <TableCell className="text-right">{p.bottles}</TableCell>
              <TableCell className="pr-5 text-right font-medium">{money(p.revenueMillimes)}</TableCell>
              {seesProfits && <TableCell className="pr-5 text-right">{p.profitMillimes === null ? <span className="text-muted-foreground">Coût manquant</span> : money(p.profitMillimes)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  )
}

function Customers({ figures: c }: { figures: NonNullable<Report['customers']> }) {
  const { money } = useFormat()
  const canOpen = useUser().can('customers.view')
  const name = ({ customerId, fullName }: CustomerFigures) =>
    canOpen && customerId !== null ? <Link to={`/clients/${customerId}`} className="underline-offset-4 hover:underline">{fullName}</Link> : fullName
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        <Stat icon={Users} label="Clients venus" value={String(c.active)} delta={<Delta now={c.active} before={c.previousActive} />} note={c.anonymousSales > 0 ? plural(c.anonymousSales, 'vente sans client', 'ventes sans client') : undefined} />
        <Stat icon={UserPlus} label="Nouveaux clients" value={String(c.added)} note="Premier achat sur la période" />
        <Stat
          icon={Repeat2} label="Clients revenus" value={c.previousActive === 0 ? '—' : `${Math.round((c.retained / c.previousActive) * 100)}\u00a0%`}
          note={c.previousActive === 0 ? 'Aucun client sur la période précédente' : `${c.retained} sur ${c.previousActive} de la période précédente`}
        />
      </div>
      <Panel>
        <h2 className="border-b px-5 py-4 text-lg font-semibold">Meilleurs clients</h2>
        {c.ranking.length === 0 && <EmptyState title="Aucun client sur cette période" description="Choisissez le client à la caisse pour suivre ses achats et sa fidélité." />}
        {c.ranking.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow><TableHead className="pl-5">Client</TableHead><TableHead className="text-right">Ventes</TableHead><TableHead className="text-right">Flacons</TableHead><TableHead className="pr-5 text-right">Achats</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {c.ranking.map((r, index) => (
                <TableRow key={index}>
                  <TableCell className="py-3 pl-5 font-medium">{name(r)}</TableCell>
                  <TableCell className="text-right">{r.saleCount}</TableCell>
                  <TableCell className="text-right">{r.bottles}</TableCell>
                  <TableCell className="pr-5 text-right font-medium">{money(r.spentMillimes)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  )
}

function Stock({ report }: { report: Report }) {
  if (report.stock.length === 0) return <Panel><EmptyState title="Aucun article en stock" description="Enregistrez une entrée de stock pour suivre ce qui part." /></Panel>
  return (
    <Panel>
      <p className="border-b px-5 py-4 text-sm text-muted-foreground">Ce qui est sorti sur la période, et combien de temps il reste au même rythme.</p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-5">Article</TableHead>
            <TableHead className="text-right">Vendu</TableHead>
            <TableHead className="text-right">Utilisé</TableHead>
            <TableHead className="text-right">Perdu</TableHead>
            <TableHead className="text-right">En stock</TableHead>
            <TableHead className="text-right">Reste pour</TableHead>
            <TableHead className="pr-5 text-right">Statut</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.stock.map((s) => {
            const quantity = (milli: number) => (milli === 0 ? <span className="text-muted-foreground">—</span> : formatQuantity(milli, s.unit))
            return (
              <TableRow key={s.itemId}>
                <TableCell className="py-3 pl-5"><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{KIND_LABELS[s.kind]}</p></TableCell>
                <TableCell className="text-right">{quantity(s.soldMilli)}</TableCell>
                <TableCell className="text-right">{quantity(s.usedMilli)}</TableCell>
                <TableCell className="text-right">{quantity(s.lostMilli)}</TableCell>
                <TableCell className="text-right">{formatQuantity(s.onHandMilli, s.unit)}</TableCell>
                <TableCell className="text-right">
                  {s.daysLeft === null ? <span className="text-muted-foreground">—</span>
                    : s.daysLeft < 7 ? <StatusBadge tone={s.daysLeft === 0 ? 'danger' : 'warning'}>{plural(s.daysLeft, 'jour')}</StatusBadge>
                    : s.daysLeft > 365 ? "Plus d'un an" : plural(s.daysLeft, 'jour')}
                </TableCell>
                <TableCell className="pr-5 text-right"><StockBadge status={s.status} /></TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Panel>
  )
}
