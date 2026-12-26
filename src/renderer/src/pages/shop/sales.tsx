import { useCallback, useState } from 'react'
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Printer, Undo2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { businessDate } from '@shared/dates'
import { addDays } from '@shared/period'
import { refundAmount } from '@shared/pricing'
import type { SaleDetail, SaleSummary } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { plural, useFormat, volume } from '@/lib/format'
import { useUser } from '@/lib/session'
import { newRef, refreshShop } from '@/lib/shop'
import { EditSheet } from '@/components/edit-sheet'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { Views } from '@/components/figures'
import { Field } from '@/components/form'
import { PrintReceipt } from '@/components/receipt'
import { RowLink, SaleBadge, SearchInput } from '@/components/shop'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const PERIODS = [
  { value: 'all', label: 'Toutes' }, { value: 'today', label: "Aujourd'hui" }, { value: 'yesterday', label: 'Hier' },
  { value: 'week', label: '7 derniers jours' }, { value: 'custom', label: 'Dates au choix' }
] as const

export function SalesPage() {
  const [search, setSearch] = useState('')
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['value']>('all')
  const [dates, setDates] = useState({ from: '', to: '' })
  const today = businessDate(new Date())
  const yesterday = addDays(today, -1)
  const { from, to } = {
    all: { from: '', to: '' }, today: { from: today, to: today }, yesterday: { from: yesterday, to: yesterday },
    week: { from: addDays(today, -6), to: today }, custom: dates
  }[period]
  const sales = useInfiniteQuery({
    queryKey: ['sales', search, from, to],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      call(api.sales.list({ ...(search && { search }), ...(from && { from }), ...(to && { to }), ...(pageParam && { beforeId: pageParam }) })),
    getNextPageParam: (page) => page.nextBeforeId
  })
  const entries = sales.data?.pages.flatMap((page) => page.entries)
  const filtered = !!(search || from || to)
  return (
    <>
      <PageHeader
        title="Ventes passées" description="Ouvrez une vente pour revoir son détail ou réimprimer son reçu."
      />
      <Panel guide="sales-list">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b px-5 py-3">
          <SearchInput value={search} onChange={setSearch} label="Rechercher une vente" placeholder="Numéro de reçu ou client" />
          <Views label="Période" value={period} options={PERIODS} onChange={setPeriod} />
          {period === 'custom' && (
            <div className="flex gap-2">
              <Input type="date" aria-label="Du" className="w-38" value={from} max={to || today} onChange={(e) => setDates({ from: e.target.value, to })} />
              <Input type="date" aria-label="Au" className="w-38" value={to} min={from || undefined} max={today} onChange={(e) => setDates({ from, to: e.target.value })} />
            </div>
          )}
        </div>
        {sales.isPending && <ListSkeleton rows={8} />}
        {sales.isError && <ErrorState error={sales.error} onRetry={() => void sales.refetch()} />}
        {entries?.length === 0 && (
          <EmptyState
            title={filtered ? 'Aucune vente trouvée' : 'Aucune vente pour le moment'}
            description={filtered ? 'Modifiez la recherche ou la période.' : 'Chaque vente encaissée apparaîtra ici avec son reçu.'}
          />
        )}
        {entries && entries.length > 0 && <SalesTable sales={entries} />}
        {sales.hasNextPage && (
          <div className="border-t p-3 text-center">
            <Button variant="ghost" disabled={sales.isFetchingNextPage} onClick={() => void sales.fetchNextPage()}>Afficher les ventes plus anciennes</Button>
          </div>
        )}
      </Panel>
    </>
  )
}

/** `withStatus` gives every sale its state and full date, as on the home page. */
export function SalesTable({ sales, showCustomer = true, withStatus = false }: { sales: SaleSummary[]; showCustomer?: boolean; withStatus?: boolean }) {
  const { money, moment, recent } = useFormat()
  const canOpen = useUser().can('sales.view')
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-5">Reçu</TableHead>
          <TableHead>Date</TableHead>
          {showCustomer && <TableHead>Client</TableHead>}
          <TableHead>Vendeur</TableHead>
          <TableHead className="text-right">Flacons</TableHead>
          <TableHead className={withStatus ? 'text-right' : 'pr-5 text-right'}>Total</TableHead>
          {withStatus && <TableHead className="pr-5 text-right">Statut</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {sales.map((sale) => (
          <TableRow key={sale.id} className="relative">
            <TableCell className="py-3 pl-5 font-medium">
              {canOpen ? <RowLink to={`/ventes/${sale.id}`}>{sale.number}</RowLink> : sale.number}
              {/* Paid is the rule: only the exception is worth a mark. */}
              {!withStatus && sale.status !== 'completed' && <span className="ml-2.5"><SaleBadge status={sale.status} /></span>}
            </TableCell>
            <TableCell>{withStatus ? moment(sale.at) : recent(sale.at)}</TableCell>
            {showCustomer && <TableCell className={sale.customerName ? '' : 'text-muted-foreground'}>{sale.customerName ?? 'Client de passage'}</TableCell>}
            <TableCell>{sale.userName}</TableCell>
            <TableCell className="text-right">{sale.bottles}</TableCell>
            <TableCell className={withStatus ? 'text-right font-medium' : 'pr-5 text-right font-medium'}>{money(sale.totalMillimes)}</TableCell>
            {withStatus && <TableCell className="pr-5 text-right"><SaleBadge status={sale.status} /></TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function SalePage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const user = useUser()
  const { money, moment, recent } = useFormat()
  const sale = useQuery({ queryKey: ['sales', id], queryFn: () => call(api.sales.get({ id })) })
  const [printing, setPrinting] = useState(false)
  const [refunding, setRefunding] = useState(false)
  const printed = useCallback(() => setPrinting(false), [])

  if (sale.isPending) return <Panel><ListSkeleton /></Panel>
  if (sale.isError) return <Panel><ErrorState error={sale.error} onRetry={() => void sale.refetch()} /></Panel>
  const { data } = sale
  const hasReduction = data.items.some((item) => item.isReward || item.discount > 0)
  return (
    <>
      <Button variant="ghost" size="sm" className="-mb-3 -ml-2 justify-self-start text-muted-foreground" onClick={() => navigate(-1)}>
        <ArrowLeft />Retour
      </Button>
      <PageHeader
        title={`Vente ${data.number}`} description={`${recent(data.at)}, par ${data.userName}`}
        actions={
          <>
            <Button variant="outline" disabled={printing} onClick={() => setPrinting(true)}><Printer />Imprimer le reçu</Button>
            {user.can('sales.cancel') && !data.refundBlocked && (
              <Button variant="outline" onClick={() => setRefunding(true)}><Undo2 />Rembourser</Button>
            )}
          </>
        }
      />
      {user.can('sales.cancel') && data.refundBlocked && data.status !== 'refunded' && (
        <p className="text-sm text-muted-foreground">{data.refundBlocked}</p>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Panel>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Parfum</TableHead>
                <TableHead className="text-right">Prix</TableHead>
                <TableHead className="text-right">Quantité</TableHead>
                {hasReduction && <TableHead className="text-right">Remise</TableHead>}
                <TableHead className="pr-5 text-right">Payé</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="py-3 pl-5">
                    <p className="font-medium">{item.productName}</p>
                    <p className="text-muted-foreground">
                      {volume(item.volumeMilli)}{item.returned > 0 && `, ${plural(item.returned, 'retourné')}`}
                    </p>
                  </TableCell>
                  <TableCell className="text-right">{money(item.unitPrice)}</TableCell>
                  <TableCell className="text-right">{item.quantity}</TableCell>
                  {hasReduction && <TableCell className="text-right">{item.isReward ? <StatusBadge tone="gold">Offert</StatusBadge> : item.discount > 0 && `−${money(item.discount)}`}</TableCell>}
                  <TableCell className="pr-5 text-right font-medium">{money(item.net)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
        <Panel className="grid gap-4 p-5 text-sm">
          <div className="flex items-center justify-between">
            <SaleBadge status={data.status} />
            {data.customerId && user.can('customers.view') && (
              <Link to={`/clients/${data.customerId}`} className="font-medium underline-offset-4 hover:underline">{data.customerName}</Link>
            )}
          </div>
          <dl className="grid gap-2">
            {[
              ['Sous-total', data.subtotal, data.subtotal !== data.totalMillimes], ['Fidélité', -data.rewards, data.rewards > 0], ['Remise', -data.discount, data.discount > 0]
            ].map(([label, value, shown]) => shown && (
              <div key={String(label)} className="flex justify-between"><dt className="text-muted-foreground">{label}</dt><dd>{money(Number(value))}</dd></div>
            ))}
            <div className="flex items-baseline justify-between border-t pt-2 first:border-0 first:pt-0">
              <dt className="font-semibold">Total</dt><dd className="text-xl font-semibold">{money(data.totalMillimes)}</dd>
            </div>
            {data.refundedMillimes > 0 && (
              <div className="flex justify-between text-destructive"><dt>Remboursé</dt><dd>{money(-data.refundedMillimes)}</dd></div>
            )}
          </dl>
          {data.refunds.length > 0 && (
            <div className="grid gap-3 border-t pt-4">
              <h2 className="font-semibold">Remboursements</h2>
              {data.refunds.map((refund) => (
                <div key={refund.id}>
                  <p className="flex justify-between font-medium"><span>{refund.reason}</span><span>{money(refund.amountMillimes)}</span></p>
                  <p className="text-xs text-muted-foreground">{moment(refund.at)}, par {refund.userName}</p>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      {printing && <PrintReceipt sale={data} onDone={printed} />}
      {refunding && <RefundSheet sale={data} onClose={() => setRefunding(false)} />}
    </>
  )
}

function RefundSheet({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const { money } = useFormat()
  const [clientRef] = useState(newRef)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [choice, setChoice] = useState<Record<number, { quantity: number; restock: boolean }>>({})
  const returnable = sale.items.filter((item) => item.returned < item.quantity)
  const chosen = returnable.flatMap((item) => {
    const line = choice[item.id]
    return line && line.quantity > 0 ? [{ item, ...line }] : []
  })
  const amount = chosen.reduce((sum, { item, quantity }) => sum + refundAmount(item, item.returned, quantity), 0)
  // A deleted perfume has no stock to go back to.
  const canRestock = (id: number): boolean => returnable.some((item) => item.id === id && item.canRestock)
  const set = (id: number, change: Partial<{ quantity: number; restock: boolean }>): void =>
    setChoice((all) => ({ ...all, [id]: { quantity: 0, restock: canRestock(id), ...all[id], ...change } }))
  // The free bottle stays with the customer: the boutique decides knowingly.
  const usedForReward = chosen.some(({ item, quantity }) => quantity > item.quantity - item.returned - item.usedForReward)

  const save = useMutation({
    mutationFn: () =>
      call(
        api.sales.refund({
          clientRef, saleId: sale.id, reason,
          lines: chosen.map(({ item, quantity, restock }) => ({ saleItemId: item.id, quantity, restock }))
        })
      ),
    onSuccess: () => {
      refreshShop()
      toast.success(amount > 0 ? `${money(amount)} à rendre au client` : 'Retour enregistré')
      onClose()
    },
    onError: (failure) => setError(errorMessage(failure))
  })
  return (
    <EditSheet
      title="Rembourser" description={`Vente ${sale.number}. La vente d'origine reste dans l'historique.`} error={error}
      pending={save.isPending} submitLabel={amount > 0 ? `Rembourser ${money(amount)}` : 'Enregistrer le retour'} onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault()
        if (chosen.length === 0) return setError('Choisissez au moins un flacon retourné.')
        if (!reason.trim()) return setError('Indiquez la raison du retour.')
        setError(null)
        save.mutate()
      }}
    >
      <Button
        type="button" variant="outline" size="sm" className="justify-self-start"
        onClick={() => setChoice(Object.fromEntries(returnable.map((i) => [i.id, { quantity: i.quantity - i.returned, restock: i.canRestock }])))}
      >
        Tout retourner
      </Button>
      <ul className="divide-y rounded-lg border">
        {returnable.map((item) => {
          const line = choice[item.id] ?? { quantity: 0, restock: item.canRestock }
          const label = `${item.productName} ${volume(item.volumeMilli)}`
          return (
            <li key={item.id} className="grid gap-3 p-4">
              <div className="flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{label}</p>
                  <p className="text-muted-foreground">{item.isReward ? 'Offert' : `${money(item.net)} payés pour ${item.quantity}`}</p>
                </div>
                <Select value={String(line.quantity)} onValueChange={(value) => set(item.id, { quantity: Number(value) })}>
                  <SelectTrigger className="w-32" aria-label={`Quantité retournée, ${label}`}><SelectValue /></SelectTrigger>
                  <SelectContent position="popper">
                    {Array.from({ length: item.quantity - item.returned + 1 }, (_, n) => (
                      <SelectItem key={n} value={String(n)}>{n === 0 ? 'Aucun' : plural(n, 'flacon')}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {line.quantity > 0 && (
                <Label className="font-normal">
                  <Switch checked={line.restock} disabled={!item.canRestock} onCheckedChange={(restock) => set(item.id, { restock })} aria-label={`Remettre en stock, ${label}`} />
                  {line.restock ? 'Remis en stock' : item.canRestock ? 'Compté comme perte, le stock ne change pas' : 'Compté comme perte : ce parfum a été supprimé'}
                </Label>
              )}
            </li>
          )
        })}
      </ul>
      {usedForReward && (
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-warning">
          Un de ces achats a déjà servi à obtenir un parfum offert. Le client garde ce parfum.
        </p>
      )}
      <Field label="Raison">
        {(props) => <Input {...props} autoComplete="off" maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />}
      </Field>
    </EditSheet>
  )
}
