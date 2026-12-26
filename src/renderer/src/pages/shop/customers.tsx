import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Gift, Plus } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { nameKey } from '@shared/text'
import type { CustomerSummary } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { useCart } from '@/lib/cart'
import { plural, useFormat, volume } from '@/lib/format'
import { useUser } from '@/lib/session'
import { customersQuery, refreshShop } from '@/lib/shop'
import { CustomerSheet } from '@/components/customer-sheet'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { LoyaltyDots, RowLink, SearchInput } from '@/components/shop'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SalesTable } from './sales'

export function CustomersPage() {
  const user = useUser()
  const { money, recentDay } = useFormat()
  const customers = useQuery(customersQuery)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const digits = search.replace(/\D/g, '')
  const shown = customers.data?.filter(
    (c) => nameKey(c.fullName).includes(nameKey(search)) || (digits.length > 1 && c.phone.replace(/\D/g, '').includes(digits))
  )
  // Without an active rule there is nothing to say about loyalty.
  const hasLoyalty = !!customers.data?.some((c) => c.loyalty.length > 0 || c.rewards > 0)
  const add = user.can('customers.manage') && <Button onClick={() => setCreating(true)}><Plus />Nouveau client</Button>
  return (
    <>
      <PageHeader title="Clients" description="Classés par montant dépensé, remboursements déduits." actions={add} />
      <Panel guide="customers">
        <div className="border-b px-5 py-3">
          <SearchInput value={search} onChange={setSearch} label="Rechercher un client" placeholder="Nom ou téléphone" />
        </div>
        {customers.isPending && <ListSkeleton rows={8} />}
        {customers.isError && <ErrorState error={customers.error} onRetry={() => void customers.refetch()} />}
        {customers.data?.length === 0 && (
          <EmptyState title="Aucun client enregistré" description="Un client enregistré cumule ses achats pour obtenir un parfum offert." action={add} />
        )}
        {!!customers.data?.length && shown?.length === 0 && <EmptyState title="Aucun client trouvé" description="Essayez une partie du nom ou du numéro." />}
        {shown && shown.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Client</TableHead>
                <TableHead>Dernière visite</TableHead>
                {hasLoyalty && <TableHead>Fidélité</TableHead>}
                <TableHead className="text-right">Flacons achetés</TableHead>
                <TableHead className="pr-5 text-right">Total dépensé</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((customer) => (
                <TableRow key={customer.id} className="relative">
                  <TableCell className="py-2.5 pl-5">
                    <span className="font-medium"><RowLink to={`/clients/${customer.id}`}>{customer.fullName}</RowLink></span>
                    {!customer.isActive && <span className="ml-2"><StatusBadge tone="neutral">Inactif</StatusBadge></span>}
                    {customer.phone && <span className="block text-xs text-muted-foreground">{customer.phone}</span>}
                  </TableCell>
                  <TableCell className={customer.lastSaleDate ? '' : 'text-muted-foreground'}>{customer.lastSaleDate ? recentDay(customer.lastSaleDate) : 'Pas encore venu'}</TableCell>
                  {hasLoyalty && <TableCell><CustomerLoyalty customer={customer} /></TableCell>}
                  <TableCell className="text-right">
                    <span className="block font-medium">{customer.bottles}</span>
                    {customer.saleCount > 0 && <span className="block text-xs text-muted-foreground">en {plural(customer.saleCount, 'vente')}</span>}
                  </TableCell>
                  <TableCell className="pr-5 text-right font-medium">{money(customer.spentMillimes)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {creating && <CustomerSheet name={search.trim()} onClose={() => setCreating(false)} />}
    </>
  )
}

/** What can be claimed, otherwise the rule closest to its reward. */
function CustomerLoyalty({ customer }: { customer: CustomerSummary }) {
  if (customer.rewards > 0) return <StatusBadge tone="gold">{plural(customer.rewards, 'parfum offert', 'parfums offerts')}</StatusBadge>
  const [closest] = [...customer.loyalty].sort((a, b) => b.progress / b.required - a.progress / a.required)
  return closest && <LoyaltyDots progress={closest} />
}

export function CustomerPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const user = useUser()
  const { money, moment, recentDay } = useFormat()
  const { setCustomer } = useCart()
  const customer = useQuery({ queryKey: ['customers', id], queryFn: () => call(api.customers.get({ id })) })
  const [editing, setEditing] = useState(false)
  const setActive = useMutation({
    mutationFn: (isActive: boolean) => call(api.customers.setActive({ id, isActive })),
    onSuccess: (saved) => {
      refreshShop()
      toast.success(saved.isActive ? `${saved.fullName} est de nouveau actif` : `${saved.fullName} n'est plus proposé à la caisse`)
    },
    onError: (error) => toast.error(errorMessage(error))
  })

  if (customer.isPending) return <Panel><ListSkeleton /></Panel>
  if (customer.isError) return <Panel><ErrorState error={customer.error} onRetry={() => void customer.refetch()} /></Panel>
  const { data } = customer
  const contact = [data.phone, data.email].filter(Boolean).join(', ')
  return (
    <>
      <Button variant="ghost" size="sm" className="-mb-3 -ml-2 justify-self-start text-muted-foreground" onClick={() => navigate(-1)}>
        <ArrowLeft />Retour
      </Button>
      <PageHeader
        title={data.fullName} description={contact || 'Aucune coordonnée enregistrée'}
        actions={
          <>
            {user.can('customers.manage') && (
              <>
                <Button variant="ghost" disabled={setActive.isPending} onClick={() => setActive.mutate(!data.isActive)}>
                  {data.isActive ? 'Désactiver' : 'Réactiver'}
                </Button>
                <Button variant="outline" onClick={() => setEditing(true)}>Modifier</Button>
              </>
            )}
            {user.can('sales.create') && data.isActive && (
              <Button
                onClick={() => {
                  setCustomer(id)
                  void navigate('/vente')
                }}
              >
                <Plus />Vendre à ce client
              </Button>
            )}
          </>
        }
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="grid min-w-0 gap-5">
          {data.loyalty.length > 0 && (
            <Panel className="grid gap-5 p-6">
              <h2 className="text-lg font-semibold">Fidélité</h2>
              {data.loyalty.map((progress) => (
                <div key={progress.ruleId} className="grid gap-2">
                  <p className="text-sm text-muted-foreground">{progress.ruleName}</p>
                  <LoyaltyDots progress={progress} explain />
                </div>
              ))}
            </Panel>
          )}
          <Panel>
            <h2 className="border-b px-5 py-4 text-lg font-semibold">Achats</h2>
            {data.sales.length === 0
              ? <EmptyState title="Aucun achat" description="Associez ce client à la caisse pour enregistrer ses achats." />
              : <SalesTable sales={data.sales} showCustomer={false} />}
          </Panel>
        </div>
        <Panel className="grid gap-5 p-6 text-sm">
          <dl className="grid gap-3">
            <div><dt className="text-muted-foreground">Total dépensé</dt><dd className="text-2xl font-semibold tracking-tight">{money(data.spentMillimes)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Flacons achetés</dt><dd>{data.bottles}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Ventes</dt><dd>{data.saleCount}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Dernière visite</dt><dd>{data.lastSaleDate ? recentDay(data.lastSaleDate) : 'Pas encore venu'}</dd></div>
          </dl>
          {data.favorites.length > 0 && (
            <div className="grid gap-2 border-t pt-4">
              <h2 className="font-semibold">Parfums préférés</h2>
              <ul className="grid gap-1.5">
                {data.favorites.map((f) => (
                  <li key={f.productId} className="flex justify-between gap-3"><span className="truncate">{f.name}</span><span className="text-muted-foreground">{plural(f.bottles, 'flacon')}</span></li>
                ))}
              </ul>
            </div>
          )}
          {data.rewardHistory.length > 0 && (
            <div className="grid gap-2 border-t pt-4">
              <h2 className="font-semibold">Parfums reçus en cadeau</h2>
              <ul className="grid gap-3">
                {data.rewardHistory.map((event) => (
                  <li key={`${event.kind}-${event.at}-${event.saleId}-${event.perfume}`} className="flex gap-3">
                    <Gift className={event.kind === 'reward' ? 'mt-0.5 size-4 shrink-0 text-gold' : 'mt-0.5 size-4 shrink-0 text-muted-foreground'} />
                    <span>
                      <span className="block">{event.perfume} {volume(event.volumeMilli)}{event.kind === 'reward_cancelled' && ', annulé'}</span>
                      <span className="text-xs text-muted-foreground">{moment(event.at)}, reçu {event.saleNumber}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.notes && <div className="grid gap-1 border-t pt-4"><h2 className="font-semibold">Notes</h2><p className="whitespace-pre-line">{data.notes}</p></div>}
        </Panel>
      </div>
      {editing && <CustomerSheet customer={data} onClose={() => setEditing(false)} />}
    </>
  )
}
