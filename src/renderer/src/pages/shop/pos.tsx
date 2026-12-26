import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { Banknote, Gift, Minus, Percent, Plus, Trash2, UserRound, X } from 'lucide-react'
import { CURRENCIES, parseMoney } from '@shared/money'
import type { Discount } from '@shared/pricing'
import { nameKey } from '@shared/text'
import type { Catalog, CustomerSummary, Quote, SaleDetail } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { useCart } from '@/lib/cart'
import { plural, useFormat, volume } from '@/lib/format'
import { useUser } from '@/lib/session'
import { cashQuery, catalogQuery, customersQuery, refreshShop } from '@/lib/shop'
import { AmountInput } from '@/components/amount-field'
import { CustomerSheet } from '@/components/customer-sheet'
import { EmptyState, ErrorState, ListSkeleton, StatusBadge, SubmitButton } from '@/components/feedback'
import { Field, FormError } from '@/components/form'
import { PrintReceipt } from '@/components/receipt'
import { LoyaltyDots, PerfumeImage, SearchInput } from '@/components/shop'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

type Dialogs = { kind: 'customer' } | { kind: 'discount'; index: number | 'total' } | { kind: 'pay' } | { kind: 'new-customer'; name: string }

export function PosPage() {
  const user = useUser()
  const { cart, clear, setCustomer } = useCart()
  const catalog = useQuery(catalogQuery)
  const customers = useQuery({ ...customersQuery, enabled: user.can('customers.view') })
  const [dialog, setDialog] = useState<Dialogs | null>(null)
  const [done, setDone] = useState<SaleDetail | null>(null)
  // Counts the sales of this visit: each one starts from a clean search.
  const [round, setRound] = useState(0)
  const quote = useQuery({
    queryKey: ['quote', cart],
    queryFn: () => call(api.sales.quote(cart)),
    enabled: cart.lines.length > 0,
    placeholderData: keepPreviousData
  })
  const customer = customers.data?.find((c) => c.id === cart.customerId) ?? null

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_23rem] max-lg:grid-cols-[minmax(0,1fr)_20rem]">
      <PriceBoard key={round} catalog={catalog} />
      <aside aria-label="Panier" data-guide="cart" className="flex min-h-0 flex-col border-l bg-card">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          {user.can('customers.view') && (
            <Button data-guide="customer" variant="outline" className="min-w-0 flex-1 justify-start" onClick={() => setDialog({ kind: 'customer' })}>
              <UserRound />
              <span className="truncate">{customer?.fullName ?? 'Client (facultatif)'}</span>
            </Button>
          )}
          {customer && (
            <Button variant="ghost" size="icon" aria-label="Retirer le client" onClick={() => setCustomer(null)}><X /></Button>
          )}
          {!user.can('customers.view') && <h2 className="font-semibold">Panier</h2>}
        </div>
        {cart.lines.length === 0 ? (
          <div className="grid flex-1 place-content-center gap-5 p-8">
            <p className="text-lg font-semibold">Le panier est vide</p>
            <ol className="grid gap-3 text-sm text-muted-foreground">
              {['Cliquez sur le volume demandé, à gauche.', ...(user.can('customers.view') ? ['Choisissez le client, si vous le connaissez.'] : []), 'Encaissez : la monnaie est calculée.'].map((text, i) => (
                <li key={text} className="flex items-baseline gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-gold-deep">{i + 1}</span>{text}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <CartContent
            quote={quote.data} error={quote.error} catalog={catalog.data} onDiscount={(index) => setDialog({ kind: 'discount', index })}
            onPay={() => setDialog({ kind: 'pay' })} stale={quote.isPlaceholderData || quote.isFetching}
          />
        )}
      </aside>

      {dialog?.kind === 'customer' && (
        <CustomerDialog
          customers={customers.data ?? []} onClose={() => setDialog(null)} onCreate={(name) => setDialog({ kind: 'new-customer', name })}
          onChoose={(id) => {
            setCustomer(id)
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === 'new-customer' && (
        <CustomerSheet name={dialog.name} onClose={() => setDialog(null)} onSaved={(saved) => setCustomer(saved.id)} />
      )}
      {dialog?.kind === 'discount' && catalog.data && (
        <DiscountDialog index={dialog.index} maxPercent={catalog.data.discounts.maxPercent} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'pay' && quote.data && (
        <PayDialog
          total={quote.data.total} onClose={() => setDialog(null)}
          onPaid={(sale) => {
            clear()
            setDialog(null)
            setDone(sale)
            refreshShop()
          }}
        />
      )}
      {done && (
        <DoneDialog
          sale={done}
          onClose={() => {
            setDone(null)
            setRound((n) => n + 1)
          }}
        />
      )}
    </div>
  )
}

/** Up to this many sizes, each has its own column; beyond, they follow one another. */
const COLUMNS = 4

/** The price list of the boutique: one line per perfume, one column per size. */
function PriceBoard({ catalog }: { catalog: ReturnType<typeof useQuery<Catalog>> }) {
  const { add, cart } = useCart()
  const { money } = useFormat()
  const { can } = useUser()
  const cash = useQuery({ ...cashQuery, enabled: can('cash.manage') })
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const products = catalog.data?.products
  const categories = [...new Set(products?.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'))
  const shown = products?.filter(
    (p) => (!category || p.category === category) && nameKey(`${p.name} ${p.code} ${p.brand}`).includes(nameKey(search))
  )
  const sizes = [...new Set(products?.flatMap((p) => p.prices.map((price) => price.volumeMilli)))].sort((a, b) => a - b)
  const hasPictures = !!products?.some((p) => p.imageId !== null)
  const list = useRef<HTMLUListElement>(null)
  return (
    <section className="flex min-h-0 min-w-0 flex-col" aria-label="Parfums en vente">
      <header className="grid gap-3 px-6 pt-5 pb-3 max-lg:px-4">
        <div className="flex items-center justify-between gap-6">
          <h1 className="shrink-0 text-2xl leading-tight font-semibold tracking-tight">Nouvelle vente</h1>
          <div data-guide="search" className="w-full max-w-sm">
            <SearchInput
              value={search} onChange={setSearch} label="Rechercher un parfum" placeholder="Nom, code ou marque" className="max-w-none" autoFocus
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                // Enter goes to the first size found, Enter again adds it. Left to
                // itself, the same key press would also click what it just reached.
                event.preventDefault()
                list.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
              }}
            />
          </div>
        </div>
        {cash.data && !cash.data.open && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-gold/40 bg-accent px-3 py-2 text-sm">
            <Banknote className="size-4 text-gold-deep" />
            <span className="flex-1">La caisse n'est pas ouverte : ces ventes ne seront pas dans le comptage du soir.</span>
            <Link to="/caisse" className="font-medium underline underline-offset-4">Ouvrir la caisse</Link>
          </p>
        )}
        {categories.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Catégories">
            {['', ...categories].map((name) => (
              <Button
                key={name} size="sm" variant={category === name ? 'default' : 'outline'} aria-pressed={category === name}
                onClick={() => setCategory(name)}
              >
                {name || 'Tous'}
              </Button>
            ))}
          </div>
        )}
      </header>
      <div data-guide="catalogue" className="min-h-0 flex-1 overflow-y-auto px-6 pb-5 max-lg:px-4">
        {catalog.isPending && <ListSkeleton rows={6} />}
        {catalog.isError && <ErrorState error={catalog.error} onRetry={() => void catalog.refetch()} />}
        {products?.length === 0 && (
          <EmptyState
            title="Aucun parfum en vente" description={can('products.manage') ? 'Ajoutez un parfum avec un prix et du stock : il apparaîtra ici, prêt à vendre.' : 'Les parfums avec un prix et du stock apparaîtront ici.'}
            action={can('products.manage') && <Button asChild><Link to="/parfums?nouveau"><Plus />Ajouter un parfum</Link></Button>}
          />
        )}
        {products && products.length > 0 && shown?.length === 0 && (
          <EmptyState title="Aucun parfum trouvé" description="Vérifiez l'orthographe ou choisissez une autre catégorie." />
        )}
        {!!shown?.length && (
          <ul ref={list} className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,30rem),1fr))] overflow-hidden rounded-xl border bg-card">
            {shown.map((product) => (
              <li key={product.id} className="-mr-px -mb-px flex items-center gap-3 border-r border-b py-1.5 pr-3 pl-4">
                {hasPictures && <PerfumeImage imageId={product.imageId} />}
                <div className="min-w-24 flex-1">
                  <p className="line-clamp-2 leading-snug font-medium" title={product.name}>{product.name}</p>
                  <p className="text-xs text-muted-foreground">{volume(product.stockMilli)} en stock</p>
                </div>
                <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(COLUMNS, sizes.length)}, minmax(5.25rem, 6.5rem))` }}>
                  {product.prices.map((price) => {
                    const chosen = cart.lines.reduce((sum, line) => sum + (line.variantId === price.variantId ? line.quantity : 0), 0)
                    return (
                      <Button
                        key={price.variantId} variant="outline"
                        className={cn('relative h-11 flex-col gap-1 px-1 font-normal hover:border-foreground/50 hover:bg-card', chosen > 0 && 'border-gold bg-accent hover:border-gold hover:bg-accent')}
                        style={sizes.length <= COLUMNS ? { gridColumn: sizes.indexOf(price.volumeMilli) + 1 } : undefined}
                        disabled={price.available === 0} onClick={() => add(price.variantId)}
                        aria-label={`Ajouter ${product.name} ${volume(price.volumeMilli)}`}
                      >
                        <span className="text-xs leading-none text-muted-foreground">{volume(price.volumeMilli)}</span>
                        <span className="leading-none font-semibold">{price.available === 0 ? 'Épuisé' : money(price.priceMillimes)}</span>
                        {chosen > 0 && <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-xs font-semibold text-sidebar">{chosen}</span>}
                      </Button>
                    )
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function CartContent({ quote, error, catalog, stale, onDiscount, onPay }: {
  quote: Quote | undefined
  error: unknown
  catalog: Catalog | undefined
  stale: boolean
  onDiscount: (index: number | 'total') => void
  onPay: () => void
}) {
  const { cart, clear, offer, remove, setQuantity } = useCart()
  const { money } = useFormat()
  // Names come from the catalogue, so a new line appears at once.
  const variants = useMemo(
    () => new Map(catalog?.products.flatMap((product) => product.prices.map((price) => [price.variantId, { product, price }] as const))),
    [catalog]
  )
  // A perfume added to a long cart must be seen arriving.
  const list = useRef<HTMLUListElement>(null)
  const count = cart.lines.length
  useEffect(() => {
    // Braces matter: scrollTo returns a promise, which React would take for a cleanup.
    if (list.current) void list.current.scrollTo({ top: list.current.scrollHeight })
  }, [count])
  const rules = catalog?.discounts
  const fresh = !stale && quote?.lines.length === cart.lines.length
  const canDiscount = (scope: 'line' | 'sale'): boolean => !!rules && rules.maxPercent > 0 && (rules.scope === scope || rules.scope === 'both')

  return (
    <>
      <ul ref={list} className="min-h-0 flex-1 divide-y overflow-y-auto">
        {cart.lines.map((line, index) => {
          const variant = variants.get(line.variantId)
          const priced = fresh ? quote.lines[index] : undefined
          const isReward = line.rewardRuleId !== null
          const name = variant?.product.name ?? priced?.productName ?? 'Parfum'
          return (
            <li key={`${line.variantId}-${line.rewardRuleId}`} className="grid gap-0.5 py-2 pr-2.5 pl-4">
              <div className="flex items-baseline gap-3 pr-1.5 text-sm">
                <p className="min-w-0 flex-1 truncate font-medium" title={name}>{name}</p>
                {isReward ? <StatusBadge tone="gold">Offert</StatusBadge> : (
                  <p className="font-medium">{priced ? money(priced.gross - (line.discount ? priced.discount : 0)) : '…'}</p>
                )}
              </div>
              <div className="flex items-center gap-1">
                <p className="mr-auto min-w-0 truncate text-xs text-muted-foreground">
                  {variant && volume(variant.price.volumeMilli)}
                  {!isReward && line.discount && priced && <span className="text-success">, −{money(priced.discount)}</span>}
                </p>
                {priced?.rewardRuleId && (
                  <Button variant="ghost" size="sm" className="h-7 text-gold-deep" aria-label={`Offrir ${name}`} onClick={() => offer(index, priced.rewardRuleId!)}>
                    <Gift />Offrir
                  </Button>
                )}
                {!isReward && canDiscount('line') && (
                  <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" aria-label={`Remise sur ${name}`} onClick={() => onDiscount(index)}>Remise</Button>
                )}
                {!isReward && (
                  <div className="flex items-center rounded-lg border">
                    <Button
                      variant="ghost" size="icon-sm" aria-label={`Une unité de moins, ${name}`} disabled={line.quantity === 1}
                      onClick={() => setQuantity(index, line.quantity - 1)}
                    ><Minus /></Button>
                    <span className="min-w-7 text-center text-sm font-medium" aria-label={`Quantité, ${name}`}>{line.quantity}</span>
                    <Button
                      variant="ghost" size="icon-sm" aria-label={`Une unité de plus, ${name}`} disabled={line.quantity >= 999}
                      onClick={() => setQuantity(index, line.quantity + 1)}
                    ><Plus /></Button>
                  </div>
                )}
                <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" aria-label={`Retirer ${name}`} title="Retirer du panier" onClick={() => remove(index)}>
                  <Trash2 />
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="grid gap-3 border-t px-4 pt-3 pb-3">
        {quote?.loyalty.map((progress) => (
          <div key={progress.ruleId} className="grid gap-1.5 rounded-lg bg-accent px-3 py-2.5">
            <p className="text-xs text-muted-foreground">{progress.ruleName}, après cette vente</p>
            <LoyaltyDots progress={progress} explain />
          </div>
        ))}
        <dl className="grid gap-1.5 text-sm">
          {!!quote && quote.subtotal !== quote.total && <Row label="Sous-total" value={money(quote.subtotal)} />}
          {!!quote?.rewards && <Row label="Fidélité" value={`−${money(quote.rewards)}`} tone="text-gold-deep" />}
          {!!quote?.discount && <Row label="Remise" value={`−${money(quote.discount)}`} tone="text-success" />}
          <div className="flex items-baseline justify-between">
            <dt className="font-semibold">Total</dt>
            <dd className="text-2xl font-semibold tracking-tight" data-testid="total">{quote ? money(quote.total) : '…'}</dd>
          </div>
        </dl>
        <FormError message={error ? errorMessage(error) : fresh && quote.problems.length > 0 ? quote.problems.join(' ') : null} />
        <Button size="lg" disabled={!fresh || quote.problems.length > 0} onClick={onPay}>Encaisser la vente</Button>
        <div className="flex justify-between">
          {canDiscount('sale') ? (
            <Button variant="ghost" size="sm" onClick={() => onDiscount('total')}><Percent />{cart.discount ? 'Modifier la remise' : 'Remise sur le total'}</Button>
          ) : <span />}
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={clear}>Vider le panier</Button>
        </div>
      </div>
    </>
  )
}

const Row = ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
  <div className={cn('flex justify-between', tone)}>
    <dt className={cn(!tone && 'text-muted-foreground')}>{label}</dt>
    <dd>{value}</dd>
  </div>
)

function CustomerDialog({ customers, onChoose, onCreate, onClose }: {
  customers: CustomerSummary[]
  onChoose: (id: number) => void
  onCreate: (name: string) => void
  onClose: () => void
}) {
  const canCreate = useUser().can('customers.manage')
  const [search, setSearch] = useState('')
  const digits = search.replace(/\D/g, '')
  const found = customers
    .filter((c) => c.isActive && (nameKey(c.fullName).includes(nameKey(search)) || (digits.length > 1 && c.phone.replace(/\D/g, '').includes(digits))))
    .slice(0, 30)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="p-6 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Choisir un client</DialogTitle>
          <DialogDescription>Ses achats compteront pour la fidélité.</DialogDescription>
        </DialogHeader>
        <Input
          type="search" autoFocus value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Rechercher un client"
          placeholder="Nom ou téléphone" onKeyDown={(event) => event.key === 'Enter' && found.length === 1 && onChoose(found[0]!.id)}
        />
        <ul className="-mx-2 max-h-72 overflow-y-auto">
          {found.map((customer) => (
            <li key={customer.id}>
              <button
                type="button" onClick={() => onChoose(customer.id)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{customer.fullName}</span>
                  <span className="block text-xs text-muted-foreground">{customer.phone || 'Sans téléphone'}</span>
                </span>
                {customer.rewards > 0 && <StatusBadge tone="gold">{plural(customer.rewards, 'parfum offert', 'parfums offerts')}</StatusBadge>}
              </button>
            </li>
          ))}
        </ul>
        {found.length === 0 && <p className="text-muted-foreground">Aucun client ne correspond.</p>}
        {canCreate && <Button variant="outline" onClick={() => onCreate(search.trim())}><Plus />Nouveau client</Button>}
      </DialogContent>
    </Dialog>
  )
}

function DiscountDialog({ index, maxPercent, onClose }: { index: number | 'total'; maxPercent: number; onClose: () => void }) {
  const { cart, setDiscount } = useCart()
  const { currency } = useFormat()
  const current = index === 'total' ? cart.discount : (cart.lines[index]?.discount ?? null)
  const [kind, setKind] = useState<Discount['kind']>(current?.kind ?? 'percent')
  const [text, setText] = useState(current?.kind === 'percent' ? String(current.value / 100).replace('.', ',') : '')
  const [amount, setAmount] = useState(current?.kind === 'amount' ? current.value : null)
  const [error, setError] = useState<string>()

  const apply = (): void => {
    if (kind === 'amount') {
      if (!amount) return setError('Indiquez un montant')
      setDiscount(index, { kind, value: amount })
    } else {
      // Same reading as amounts: "12,5" and at most two decimals.
      const percent = /^\d{1,3}([.,]\d{1,2})?$/.test(text.trim()) ? (parseMoney(text, 'TND') ?? 0) / 10 : 0
      if (percent < 1 || percent > 10_000) return setError('Entre 0,01 et 100')
      if (percent > maxPercent * 100) return setError(`${maxPercent} % maximum`)
      setDiscount(index, { kind, value: percent })
    }
    onClose()
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="p-6 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">{index === 'total' ? 'Remise sur le total' : 'Remise sur cet article'}</DialogTitle>
          <DialogDescription>{maxPercent < 100 ? `Vous pouvez accorder jusqu'à ${maxPercent} %.` : 'En pourcentage ou en montant.'}</DialogDescription>
        </DialogHeader>
        <form
          noValidate className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            apply()
          }}
        >
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Type de remise">
            {(['percent', 'amount'] as const).map((value) => (
              <Button
                key={value} type="button" variant={kind === value ? 'default' : 'outline'} aria-pressed={kind === value}
                onClick={() => {
                  setKind(value)
                  setError(undefined)
                }}
              >
                {value === 'percent' ? 'Pourcentage' : `Montant (${CURRENCIES[currency].symbol})`}
              </Button>
            ))}
          </div>
          <Field label={kind === 'percent' ? 'Pourcentage' : 'Montant de la remise'} error={error}>
            {(props) =>
              kind === 'percent'
                ? <Input {...props} autoFocus inputMode="decimal" autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} />
                : <AmountInput {...props} key="amount" autoFocus kind="money" value={amount} onChange={setAmount} />
            }
          </Field>
          <div className="flex justify-end gap-2">
            {current && (
              <Button
                type="button" variant="ghost" className="mr-auto text-destructive"
                onClick={() => {
                  setDiscount(index, null)
                  onClose()
                }}
              >
                Retirer la remise
              </Button>
            )}
            <Button type="submit">Appliquer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PayDialog({ total, onPaid, onClose }: { total: number; onPaid: (sale: SaleDetail) => void; onClose: () => void }) {
  const { cart, clientRef } = useCart()
  const { money } = useFormat()
  const [received, setReceived] = useState<number | null>(null)
  const pay = useMutation({
    mutationFn: () => call(api.sales.create({ ...cart, clientRef, expectedTotal: total, receivedMillimes: received })),
    onSuccess: onPaid
  })
  const unreadable = Number.isNaN(received)
  const missing = received !== null && !unreadable && received < total
  // The notes a customer is likely to hand over for this total.
  const notes = [...new Set([10_000, 20_000, 50_000].map((note) => Math.ceil(total / note) * note))].filter((n) => n > total).slice(0, 3)
  return (
    <Dialog open onOpenChange={(open) => !open && !pay.isPending && onClose()}>
      <DialogContent className="p-6 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Encaisser</DialogTitle>
          <DialogDescription>{total === 0 ? 'Rien à payer : la vente est entièrement offerte.' : 'Paiement en espèces.'}</DialogDescription>
        </DialogHeader>
        <form
          noValidate className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            if (!missing && !unreadable) pay.mutate()
          }}
        >
          <p className="text-4xl font-semibold tracking-tight">{money(total)}</p>
          {total > 0 && (
            <>
              <Field
                label="Montant reçu" hint="Laissez vide si le client donne le compte exact."
                error={unreadable ? 'Montant invalide' : missing ? `Il manque ${money(total - received)}` : undefined}
              >
                {(props) => <AmountInput {...props} autoFocus kind="money" className="h-11 text-lg" value={received} onChange={setReceived} />}
              </Field>
              <div className="grid auto-cols-fr grid-flow-col gap-2" role="group" aria-label="Billets donnés">
                {notes.map((note) => (
                  <Button key={note} type="button" variant="outline" className={cn('h-11 px-1', received === note && 'border-gold bg-accent hover:bg-accent')} aria-pressed={received === note} onClick={() => setReceived(note)}>{money(note)}</Button>
                ))}
              </div>
              {received !== null && !missing && !unreadable && received > total && (
                <p className="flex items-baseline justify-between rounded-lg bg-accent px-4 py-3">
                  <span>À rendre</span>
                  <span className="text-xl font-semibold">{money(received - total)}</span>
                </p>
              )}
            </>
          )}
          <FormError message={pay.error && errorMessage(pay.error)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={pay.isPending} onClick={onClose}>Retour au panier</Button>
            <SubmitButton pending={pay.isPending} disabled={missing || unreadable}>Valider la vente</SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DoneDialog({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const { money } = useFormat()
  const [printing, setPrinting] = useState(false)
  const change = sale.receivedMillimes - sale.totalMillimes
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="p-6 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Vente enregistrée</DialogTitle>
          <DialogDescription>Reçu {sale.number}, {money(sale.totalMillimes)}</DialogDescription>
        </DialogHeader>
        {change > 0 && (
          <p className="flex items-baseline justify-between rounded-lg bg-accent px-4 py-3">
            <span>À rendre</span>
            <span className="text-2xl font-semibold">{money(change)}</span>
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={printing} onClick={() => setPrinting(true)}>Imprimer le reçu</Button>
          <Button autoFocus onClick={onClose}>Nouvelle vente</Button>
        </div>
        {printing && <PrintReceipt sale={sale} onDone={() => setPrinting(false)} />}
      </DialogContent>
    </Dialog>
  )
}
