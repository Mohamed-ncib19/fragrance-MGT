import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { Gift, Plus } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { nameKey } from '@shared/text'
import type { CustomerSummary } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { useCart } from '@/lib/cart'
import { plural, useFormat, volume } from '@/lib/format'
import { queryClient, useUser } from '@/lib/session'
import { customersQuery, refreshShop } from '@/lib/shop'
import { CustomerSheet } from '@/components/customer-sheet'
import { DeleteButton, DeleteDialog } from '@/components/delete-dialog'
import { EmptyState, ErrorState, ListSkeleton, Panel, StatusBadge } from '@/components/feedback'
import { LoyaltyCard } from '@/components/loyalty-card'
import { Avatar, SearchInput } from '@/components/shop'
import { Button } from '@/components/ui/button'
import { SaleRow } from './sales'

/** Everyone on the left, one person on the right. Each side scrolls on its own, as at the till. */
export function CustomersPage() {
  const chosen = Number(useParams().id) || null
  const navigate = useNavigate()
  const { can, has } = useUser()
  const customers = useQuery(customersQuery)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const digits = search.replace(/\D/g, '')
  const shown = customers.data?.filter(
    (c) => nameKey(c.fullName).includes(nameKey(search)) || (digits.length > 1 && c.phone.replace(/\D/g, '').includes(digits))
  )
  // Nobody chosen yet: the first of the list, which typing a name brings to the top.
  const currentId = chosen ?? shown?.[0]?.id ?? null
  const add = can('customers.manage') && <Button onClick={() => setCreating(true)}><Plus />Nouveau client</Button>
  return (
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)]">
      <header className="flex items-center justify-between gap-4 border-b px-6 py-4 max-lg:px-5">
        <h1 className="text-2xl leading-tight font-semibold tracking-tight">Clients</h1>
        {add}
      </header>
      {customers.isPending && <ListSkeleton rows={8} />}
      {customers.isError && <ErrorState error={customers.error} onRetry={() => void customers.refetch()} />}
      {customers.data?.length === 0 && (
        <EmptyState title="Aucun client enregistré" description={has('loyalty') ? 'Un client enregistré cumule ses achats pour obtenir un parfum offert.' : 'Enregistrez un client pour retrouver ses achats et ses parfums préférés.'} action={add} />
      )}
      {!!customers.data?.length && shown && (
        <div className="grid min-h-0 grid-cols-[21rem_minmax(0,1fr)] max-lg:grid-cols-[17rem_minmax(0,1fr)]">
          <section data-guide="customers" aria-label="Liste des clients" className="flex min-h-0 flex-col border-r">
            <div className="grid gap-2 p-4 pb-3">
              <SearchInput value={search} onChange={setSearch} label="Rechercher un client" placeholder="Nom ou téléphone" className="max-w-none" />
              <p className="text-xs text-muted-foreground">{plural(shown.length, 'client')}, par montant dépensé</p>
            </div>
            {shown.length === 0
              ? <EmptyState title="Aucun client trouvé" description="Essayez une partie du nom ou du numéro." />
              : (
                <ul className="relative min-h-0 flex-1 overflow-y-auto px-2 pb-4">
                  {shown.map((customer) => <Row key={customer.id} customer={customer} isCurrent={customer.id === currentId} />)}
                </ul>
              )}
          </section>
          {/* Another person starts from the top. */}
          <section key={currentId} aria-label="Fiche du client" className="relative min-h-0 overflow-y-auto p-5">
            {currentId !== null && <CustomerCard id={currentId} />}
          </section>
        </div>
      )}
      {creating && (
        <CustomerSheet
          name={search.trim()} onClose={() => setCreating(false)}
          onSaved={(saved) => {
            setSearch('')
            void navigate(`/clients/${saved.id}`)
          }}
        />
      )}
    </div>
  )
}

function Row({ customer, isCurrent }: { customer: CustomerSummary; isCurrent: boolean }) {
  const { money } = useFormat()
  const row = useRef<HTMLLIElement>(null)
  // Opened from a sale or a report, the person may be far down the list.
  useEffect(() => {
    if (isCurrent) row.current?.scrollIntoView({ block: 'nearest' })
  }, [isCurrent])
  return (
    <li ref={row}>
      <Link
        to={`/clients/${customer.id}`} aria-current={isCurrent ? 'page' : undefined}
        className={cn('flex items-center gap-3 rounded-lg px-2.5 py-2.5 outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', isCurrent && 'bg-accent hover:bg-accent', !customer.isActive && 'opacity-60')}
      >
        <Avatar name={customer.fullName} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{customer.fullName}</span>
          <span className="block truncate text-xs text-muted-foreground">{customer.isActive ? customer.phone || 'Sans téléphone' : 'Inactif'}</span>
        </span>
        <span className="grid shrink-0 justify-items-end gap-0.5 text-xs text-muted-foreground">
          {customer.spentMillimes > 0 && <span>{money(customer.spentMillimes)}</span>}
          {customer.rewards > 0 && <span className="inline-flex items-center gap-1 font-medium text-gold-deep"><Gift className="size-3.5" aria-hidden="true" />{plural(customer.rewards, 'offert')}</span>}
        </span>
      </Link>
    </li>
  )
}

function CustomerCard({ id }: { id: number }) {
  const navigate = useNavigate()
  const { can } = useUser()
  const { money, moment, recentDay } = useFormat()
  const { cart, setCustomer } = useCart()
  const customer = useQuery({ queryKey: ['customers', id], queryFn: () => call(api.customers.get({ id })) })
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null)
  const setActive = useMutation({
    mutationFn: (isActive: boolean) => call(api.customers.setActive({ id, isActive })),
    onSuccess: (saved) => {
      refreshShop()
      toast.success(saved.isActive ? `${saved.fullName} est de nouveau actif` : `${saved.fullName} n'est plus proposé à la caisse`)
    },
    onError: (error) => toast.error(errorMessage(error))
  })
  const remove = useMutation({
    mutationFn: () => call(api.customers.remove({ id })),
    onSuccess: () => {
      if (cart.customerId === id) setCustomer(null)
      toast.success(`La fiche de ${customer.data?.fullName} est supprimée`)
      // Leaves before reading the list again: this person is no longer in it.
      void navigate('/clients', { replace: true })
      queryClient.removeQueries({ queryKey: ['customers', id] })
      refreshShop()
    },
    onError: (error) => toast.error(errorMessage(error))
  })

  if (customer.isPending) return <Panel><ListSkeleton /></Panel>
  if (customer.isError) return <Panel><ErrorState error={customer.error} onRetry={() => void customer.refetch()} /></Panel>
  const { data } = customer
  const figures: [string, string][] = [
    ['Total dépensé', money(data.spentMillimes)], ['Flacons achetés', String(data.bottles)], ['Ventes', String(data.saleCount)],
    ['Dernière visite', data.lastSaleDate ? recentDay(data.lastSaleDate) : 'Pas encore venu']
  ]
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
      <Panel guide="customer-card" className="grid gap-5 p-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
          <Avatar name={data.fullName} className="size-20 text-2xl" />
          <div className="min-w-44 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl leading-tight font-semibold tracking-tight">{data.fullName}</h2>
              {!data.isActive && <StatusBadge tone="neutral">Inactif</StatusBadge>}
            </div>
            <p className="mt-1 text-muted-foreground">{data.phone || 'Sans téléphone'}</p>
            {data.email && <p className="text-sm break-all text-muted-foreground">{data.email}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {can('customers.manage') && (
              <>
                <Button variant="ghost" disabled={setActive.isPending} onClick={() => setActive.mutate(!data.isActive)}>{data.isActive ? 'Désactiver' : 'Réactiver'}</Button>
                <Button variant="outline" onClick={() => setOpen('edit')}>Modifier</Button>
              </>
            )}
            {can('customers.delete') && <DeleteButton name={data.fullName} disabled={remove.isPending} onClick={() => setOpen('delete')} />}
            {can('sales.create') && data.isActive && (
              <Button
                onClick={() => {
                  setCustomer(id)
                  void navigate('/vente')
                }}
              >
                <Plus />Vendre à ce client
              </Button>
            )}
          </div>
        </div>
        {data.loyalty.map((progress) => (
          <LoyaltyCard key={progress.ruleId} progress={progress} title={data.loyalty.length > 1 ? progress.ruleName : 'Programme de fidélité'} />
        ))}
        <dl className="flex flex-wrap gap-x-10 gap-y-3 border-t pt-4">
          {figures.map(([label, value]) => (
            <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-lg leading-snug font-semibold tracking-tight">{value}</dd></div>
          ))}
        </dl>
        {data.notes && <div className="border-t pt-4"><h3 className="text-sm text-muted-foreground">Notes</h3><p className="mt-0.5 whitespace-pre-line">{data.notes}</p></div>}
      </Panel>
      <Panel>
        <h3 className="px-5 py-4 text-lg font-semibold">Achats</h3>
        {data.sales.length === 0
          ? <EmptyState title="Aucun achat" description="Associez ce client à la caisse pour enregistrer ses achats." />
          : <ul className="divide-y border-t">{data.sales.map((sale) => <SaleRow key={sale.id} sale={sale} ofCustomer />)}</ul>}
      </Panel>
      {(data.favorites.length > 0 || data.rewardHistory.length > 0) && (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {data.favorites.length > 0 && (
            <Panel className="grid gap-3 p-5">
              <h3 className="text-lg font-semibold">Parfums préférés</h3>
              <ul className="grid gap-2 text-sm">
                {data.favorites.map((f) => (
                  <li key={f.productId} className="flex justify-between gap-3"><span className="truncate">{f.name}</span><span className="shrink-0 text-muted-foreground">{plural(f.bottles, 'flacon')}</span></li>
                ))}
              </ul>
            </Panel>
          )}
          {data.rewardHistory.length > 0 && (
            <Panel className="grid gap-3 p-5">
              <h3 className="text-lg font-semibold">Parfums reçus en cadeau</h3>
              <ul className="grid gap-3 text-sm">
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
            </Panel>
          )}
        </div>
      )}
      {open === 'edit' && <CustomerSheet customer={data} onClose={() => setOpen(null)} />}
      {open === 'delete' && (
        <DeleteDialog
          name={data.fullName} onClose={() => setOpen(null)} onDelete={() => remove.mutate()}
          instead={data.isActive && can('customers.manage') ? { label: 'Désactiver', onSelect: () => setActive.mutate(false) } : undefined}
        >
          <p>Cette suppression est définitive : sa fiche, son numéro{data.notes && ', vos notes'}{data.loyalty.length > 0 && ' et sa fidélité'} disparaissent de l'application.</p>
          {data.rewards > 0 && <p className="font-medium text-warning">{data.rewards > 1 ? `${data.rewards} parfums offerts l'attendent encore : ils seront perdus.` : 'Un parfum offert l\'attend encore : il sera perdu.'}</p>}
          <p>{data.saleCount === 0 ? "Aucune vente n'est à son nom." : data.saleCount === 1 ? 'Sa vente reste dans vos comptes, à son nom.' : `Ses ${data.saleCount} ventes restent dans vos comptes, à son nom.`}</p>
          {data.isActive && can('customers.manage') && <p>Désactiver garde sa fiche, mais ne la propose plus à la vente.</p>}
        </DeleteDialog>
      )}
    </div>
  )
}
