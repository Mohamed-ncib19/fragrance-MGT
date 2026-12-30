import { useState, type ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { Banknote, PackagePlus, Plus, ReceiptText, Scale, ShoppingBag, Undo2, type LucideIcon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import type { z } from 'zod'
import { businessDate } from '@shared/dates'
import { JOURNAL_KINDS, expenseSchema, type PeriodQuery } from '@shared/schemas'
import type { Expense, FinanceFigures, FinanceSummary, JournalEntry, JournalKind } from '@shared/types'
import { api, call, errorMessage, showFieldErrors } from '@/lib/api'
import { plural, useFormat } from '@/lib/format'
import { JOURNAL_LABELS } from '@/lib/labels'
import { useUser } from '@/lib/session'
import { cashQuery, expensesQuery, financeQuery, newRef, refreshShop } from '@/lib/shop'
import { blank, useSave } from '@/lib/use-save'
import { AmountField } from '@/components/amount-field'
import { ResultChart } from '@/components/charts'
import { EditSheet } from '@/components/edit-sheet'
import { ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { Delta, RankedBars, Views } from '@/components/figures'
import { Field } from '@/components/form'
import { usePeriod } from '@/components/period'
import { byDay, DayGroup, RowLink } from '@/components/shop'
import { ToggleField } from '@/components/toggle-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const VIEWS = [{ value: 'result', label: 'Résultat' }, { value: 'expenses', label: 'Dépenses' }, { value: 'journal', label: 'Opérations' }] as const
type View = (typeof VIEWS)[number]['value']

export function FinancePage() {
  const canManage = useUser().can('finance.manage')
  const { query, picker } = usePeriod()
  const [view, setView] = useState<View>('result')
  const [adding, setAdding] = useState(false)
  return (
    <>
      <PageHeader
        title="Finances" description="Ce que la boutique gagne, une fois les parfums et les dépenses payés."
        actions={canManage && <Button onClick={() => setAdding(true)}><Plus />Nouvelle dépense</Button>}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div data-guide="finance-tabs"><Views label="Vue" value={view} options={VIEWS} onChange={setView} /></div>
        <div className="flex flex-wrap items-center gap-2">{picker}</div>
      </div>
      {view === 'result' && <Result query={query} onShowAll={() => setView('journal')} />}
      {view === 'expenses' && <Expenses query={query} />}
      {view === 'journal' && <Journal query={query} />}
      {adding && <ExpenseSheet query={query} onClose={() => setAdding(false)} />}
    </>
  )
}

function Result({ query, onShowAll }: { query: PeriodQuery; onShowAll: () => void }) {
  const { money } = useFormat()
  const canFix = useUser().can('products.view')
  const summary = useQuery(financeQuery(query))
  const recent = useQuery({ queryKey: ['journal', 'recent', query], queryFn: () => call(api.finance.journal({ ...query, limit: 8 })) })
  if (summary.isPending) return <Panel><ListSkeleton rows={8} /></Panel>
  if (summary.isError) return <Panel><ErrorState error={summary.error} onRetry={() => void summary.refetch()} /></Panel>
  const { current, expensesByCategory, purchases } = summary.data
  return (
    <>
      <Headline summary={summary.data} />
      {current.uncostedBottles > 0 && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-gold/40 bg-accent px-5 py-3.5 text-sm">
          <span className="min-w-64 flex-1">
            {plural(current.uncostedBottles, 'flacon vendu', 'flacons vendus')} sans coût connu : le bénéfice ne peut pas être calculé. Indiquez ce que ces parfums vous reviennent, les ventes passées seront complétées.
          </span>
          {canFix && <Button size="sm" variant="outline" asChild><Link to="/parfums">Indiquer les coûts</Link></Button>}
        </p>
      )}
      <ResultChart summary={summary.data} />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div className="grid grid-cols-1 gap-5">
          <Statement figures={current} />
          {expensesByCategory.length > 0 && <Categories summary={summary.data} />}
        </div>
        <Panel>
          <div className="flex items-center justify-between gap-4 border-b px-5 py-3">
            <h2 className="text-lg font-semibold">Dernières opérations</h2>
            <Button variant="ghost" size="sm" onClick={onShowAll}>Voir tout</Button>
          </div>
          {recent.isPending && <ListSkeleton rows={4} />}
          {recent.isError && <ErrorState error={recent.error} onRetry={() => void recent.refetch()} />}
          {recent.data?.entries.length === 0 && <EmptyState title="Aucune opération sur cette période" description="Les ventes, les dépenses et les achats de stock apparaîtront ici." />}
          {!!recent.data?.entries.length && <ul className="divide-y">{recent.data.entries.map((entry, i) => <Operation key={i} entry={entry} withDay />)}</ul>}
        </Panel>
      </div>
      {purchases.totalMillimes > 0 && (
        <p className="text-sm text-muted-foreground">
          Achats de stock sur la période : {money(purchases.totalMillimes)}
          {purchases.unpriced > 0 && `, sans compter ${plural(purchases.unpriced, 'entrée')} sans prix`}. Ils ne sont pas retirés du bénéfice : le coût d'un parfum compte le jour où il est vendu.
        </p>
      )}
    </>
  )
}

/** What is left, then where each part of the revenue went. Only what is left is gold. */
function Headline({ summary: { current: c, previous: p } }: { summary: FinanceSummary }) {
  const { money } = useFormat()
  const profit = c.netProfitMillimes
  const parts = [
    { label: 'Coût des parfums', value: c.costMillimes ?? 0, fill: '#6e655c' },
    { label: 'TVA', value: c.vatMillimes, fill: '#463f39' },
    { label: 'Dépenses', value: c.expensesMillimes, fill: '#a89d91' },
    { label: 'Bénéfice net', value: profit ?? 0, fill: 'var(--gold)' }
  ].filter(({ value }) => value !== 0)
  // The parts make up the revenue only while none of them is negative.
  const divides = profit !== null && c.revenueMillimes > 0 && parts.every(({ value }) => value > 0)
  const share = (value: number): string => {
    const percent = (value / c.revenueMillimes) * 100
    return `${percent > 0 && percent < 1 ? 'moins de 1' : Math.round(percent)}\u00a0%`
  }
  const figure = (label: string, value: number | null, delta: ReactNode, note?: string) => (
    <section aria-label={label} className="min-w-0">
      <p className="text-sm">{label}</p>
      <p className="mt-0.5 text-xl leading-tight font-semibold tracking-tight text-sidebar-accent-foreground">{value === null ? 'À compléter' : money(value)}</p>
      <p className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-sm">{delta}{note}</p>
    </section>
  )
  return (
    <div data-guide="finance-result" className="brand-surface grid gap-7 rounded-2xl p-7 text-sidebar-foreground max-lg:p-6">
      <div className="flex flex-wrap items-end gap-x-12 gap-y-6">
        <section aria-label="Bénéfice net" className="mr-auto min-w-0">
          <p>Bénéfice net</p>
          <p className={cn('mt-1 text-5xl leading-none font-semibold tracking-tight', profit === null ? 'text-3xl text-sidebar-accent-foreground' : profit < 0 ? 'text-destructive-light' : 'text-[#e4b673]')}>
            {profit === null ? 'À compléter' : money(profit)}
          </p>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-2 text-sm">
            <Delta now={profit} before={p.netProfitMillimes} onDark />
            {profit === null ? 'Il manque des coûts' : p.netProfitMillimes !== null && p.saleCount > 0 ? `${money(p.netProfitMillimes)} sur la période précédente` : 'Pas de période précédente à comparer'}
          </p>
        </section>
        {figure("Chiffre d'affaires", c.revenueMillimes, <Delta now={c.revenueMillimes} before={p.revenueMillimes} onDark />, plural(c.saleCount, 'vente'))}
        {figure('Marge', c.grossProfitMillimes, <Delta now={c.grossProfitMillimes} before={p.grossProfitMillimes} onDark />, 'avant dépenses')}
        {figure('Dépenses', c.expensesMillimes, <Delta now={c.expensesMillimes} before={p.expensesMillimes} upIsGood={false} onDark />, c.expensesMillimes === 0 ? 'Aucune enregistrée' : undefined)}
      </div>
      {divides && (
        <div className="grid gap-3.5">
          <div aria-hidden="true" className="flex h-4 gap-0.5 overflow-hidden rounded-full">
            {parts.map(({ label, value, fill }) => <span key={label} className="min-w-1" style={{ flexGrow: value, flexBasis: 0, background: fill }} />)}
          </div>
          <ul aria-label="Où va le chiffre d'affaires" className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
            {parts.map(({ label, value, fill }) => (
              <li key={label} className="flex items-center gap-2">
                <span aria-hidden="true" className="size-2.5 rounded-full ring-1 ring-white/20" style={{ background: fill }} />
                {label}<span className="font-semibold text-sidebar-accent-foreground">{share(value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {profit !== null && profit < 0 && <p className="text-sm">Sur cette période, il manque {money(-profit)} pour couvrir {c.expensesMillimes > 0 ? 'vos parfums et vos dépenses' : 'le coût de vos parfums'}.</p>}
    </div>
  )
}

function Statement({ figures: c }: { figures: FinanceFigures }) {
  const { money } = useFormat()
  const line = (label: string, value: number | null, kind: 'in' | 'out' | 'total' = 'in', isShare = true) => (
    <div className={cn('grid grid-cols-[minmax(0,1fr)_auto_4rem] items-baseline gap-3 px-5 py-2.5', kind === 'total' && 'bg-muted/60 font-semibold')}>
      <dt>{label}</dt>
      <dd className="text-right">{value === null ? <span className="font-normal text-muted-foreground">Coûts à compléter</span> : <>{kind === 'out' && value !== 0 && '− '}{money(value)}</>}</dd>
      <dd className="text-right text-sm font-normal text-muted-foreground">{isShare && value !== null && c.revenueMillimes > 0 && `${Math.round((value / c.revenueMillimes) * 100)}\u00a0%`}</dd>
    </div>
  )
  return (
    <Panel className="overflow-hidden">
      <div className="flex items-baseline justify-between gap-4 border-b px-5 py-4">
        <h2 className="text-lg font-semibold">De la vente au bénéfice</h2>
        {c.revenueMillimes > 0 && <p className="text-xs text-muted-foreground">Part du chiffre d'affaires</p>}
      </div>
      <dl className="py-1.5 text-sm">
        {c.refundsMillimes !== 0 && line('Ventes', c.salesMillimes, 'in', false)}
        {c.refundsMillimes !== 0 && line('Remboursements', c.refundsMillimes, 'out', false)}
        {line("Chiffre d'affaires", c.revenueMillimes, 'total')}
        {c.vatMillimes !== 0 && line('TVA comprise dans les prix', c.vatMillimes, 'out')}
        {line('Coût des parfums vendus', c.costMillimes, 'out')}
        {line('Marge', c.grossProfitMillimes, 'total')}
        {line('Dépenses', c.expensesMillimes, 'out')}
        {line('Bénéfice net', c.netProfitMillimes, 'total')}
      </dl>
      {(c.discountsMillimes > 0 || c.rewardsMillimes > 0) && (
        <p className="border-t px-5 py-3 text-sm text-muted-foreground">
          Déjà déduit des ventes : {[
            c.discountsMillimes > 0 && `${money(c.discountsMillimes)} de remises`, c.rewardsMillimes > 0 && `${money(c.rewardsMillimes)} de parfums offerts`
          ].filter(Boolean).join(' et ')}.
        </p>
      )}
    </Panel>
  )
}

function Categories({ summary: { current, expensesByCategory } }: { summary: FinanceSummary }) {
  const { money } = useFormat()
  return (
    <Panel className="grid gap-4 p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold">Vos dépenses</h2>
        <p className="font-semibold">{money(current.expensesMillimes)}</p>
      </div>
      <RankedBars rows={expensesByCategory.map((c) => ({ key: c.category, label: c.category, value: c.amountMillimes, text: money(c.amountMillimes) }))} />
    </Panel>
  )
}

const KIND_ICONS: Record<JournalKind, LucideIcon> = {
  sale: ShoppingBag, refund: Undo2, expense: ReceiptText, purchase: PackagePlus, cash: Banknote, difference: Scale
}

function Operation({ entry, withDay = false }: { entry: JournalEntry; withDay?: boolean }) {
  const { money, recentDay, time } = useFormat()
  const canOpen = useUser().can('sales.view')
  const Icon = KIND_ICONS[entry.kind]
  const isIn = entry.amountMillimes > 0
  return (
    <li className="relative flex items-center gap-3.5 px-5 py-3 text-sm transition-colors hover:bg-accent/40">
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', isIn ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground')}><Icon className="size-4.5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{entry.saleId !== null && canOpen ? <RowLink to={`/ventes/${entry.saleId}`}>{entry.label}</RowLink> : entry.label}</p>
        <p className="text-muted-foreground">{JOURNAL_LABELS[entry.kind]}, {withDay ? recentDay(entry.businessDate).toLowerCase() : time(entry.at)}</p>
      </div>
      <span className={cn('shrink-0 font-semibold', isIn && 'text-success')}>{isIn ? '+' : '−'} {money(Math.abs(entry.amountMillimes))}</span>
    </li>
  )
}

function Journal({ query }: { query: PeriodQuery }) {
  const { has } = useUser()
  const [kind, setKind] = useState<JournalKind | 'all'>('all')
  const journal = useInfiniteQuery({
    queryKey: ['journal', query, kind],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => call(api.finance.journal({ ...query, offset: pageParam, ...(kind !== 'all' && { kind }) })),
    getNextPageParam: (page, pages) => (page.hasMore ? pages.reduce((n, p) => n + p.entries.length, 0) : null)
  })
  const entries = journal.data?.pages.flatMap((page) => page.entries)
  const kinds = JOURNAL_KINDS.filter((k) => has('cash') || (k !== 'cash' && k !== 'difference'))
  return (
    <Panel>
      <div className="px-5 py-3.5">
        <Views
          label="Type d'opération" value={kind} onChange={setKind}
          options={[{ value: 'all', label: 'Toutes' }, ...kinds.map((k) => ({ value: k, label: JOURNAL_LABELS[k] }))]}
        />
      </div>
      {journal.isPending && <ListSkeleton rows={8} />}
      {journal.isError && <ErrorState error={journal.error} onRetry={() => void journal.refetch()} />}
      {entries?.length === 0 && <EmptyState title="Aucune opération sur cette période" description="Choisissez une autre période ou un autre type d'opération." />}
      {entries && byDay(entries).map(([date, all]) => <DayGroup key={date} date={date}>{all.map((entry, i) => <Operation key={i} entry={entry} />)}</DayGroup>)}
      {journal.hasNextPage && (
        <div className="border-t p-3 text-center">
          <Button variant="ghost" disabled={journal.isFetchingNextPage} onClick={() => void journal.fetchNextPage()}>Afficher les opérations plus anciennes</Button>
        </div>
      )}
    </Panel>
  )
}

function Expenses({ query }: { query: PeriodQuery }) {
  const { money, day } = useFormat()
  const canManage = useUser().can('finance.manage')
  const expenses = useQuery(expensesQuery(query))
  const summary = useQuery(financeQuery(query))
  const [cancelling, setCancelling] = useState<Expense | null>(null)
  const cancel = useMutation({
    mutationFn: ({ id }: Expense) => call(api.expenses.cancel({ id })),
    onSuccess: () => {
      refreshShop()
      toast.success('Dépense annulée')
    },
    onError: (error) => toast.error(errorMessage(error))
  })
  const entries = expenses.data?.entries
  return (
    <>
      <div className={cn('grid grid-cols-1 items-start gap-5', !!summary.data?.expensesByCategory.length && 'lg:grid-cols-[minmax(0,1fr)_20rem]')}>
        <Panel>
          <p className="px-5 py-4 text-sm text-muted-foreground">Loyer, salaires, factures… Les achats de parfum et de flacons s'enregistrent avec le stock.</p>
          {expenses.isPending && <ListSkeleton rows={6} />}
          {expenses.isError && <ErrorState error={expenses.error} onRetry={() => void expenses.refetch()} />}
          {entries?.length === 0 && <EmptyState title="Aucune dépense sur cette période" description="Une dépense enregistrée est retirée du bénéfice à la date que vous indiquez." />}
          {entries && byDay(entries).map(([date, all]) => (
            <DayGroup key={date} date={date}>
              {all.map((e) => (
                <li key={e.id} aria-label={e.category} className={cn('flex items-center gap-3.5 px-5 py-3 text-sm', e.isCancelled && 'text-muted-foreground')}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><ReceiptText className="size-4.5" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{e.category}{e.description && <span className="font-normal text-muted-foreground">, {e.description}</span>}</p>
                    <p className="text-muted-foreground">Par {e.userName}{e.fromDrawer && ', payée avec la caisse'}</p>
                  </div>
                  <span className={cn('shrink-0 text-base font-semibold', e.isCancelled && 'font-medium line-through')}>{money(e.amountMillimes)}</span>
                  {e.isCancelled ? <StatusBadge tone="neutral">Annulée</StatusBadge>
                    : canManage && <Button variant="ghost" size="sm" aria-label={`Annuler la dépense ${e.category} du ${day(e.businessDate)}`} onClick={() => setCancelling(e)}>Annuler</Button>}
                </li>
              ))}
            </DayGroup>
          ))}
        </Panel>
        {!!summary.data?.expensesByCategory.length && <Categories summary={summary.data} />}
      </div>
      <ConfirmDialog
        open={cancelling !== null} onOpenChange={(open) => !open && setCancelling(null)} title="Annuler cette dépense ?"
        description={cancelling ? `${cancelling.category}, ${money(cancelling.amountMillimes)}. Elle reste visible dans la liste, mais ne compte plus.` : ''}
        confirmLabel="Annuler la dépense" destructive
        onConfirm={() => {
          if (cancelling) cancel.mutate(cancelling)
          setCancelling(null)
        }}
      />
    </>
  )
}

type ExpenseForm = z.input<typeof expenseSchema>

function ExpenseSheet({ query, onClose }: { query: PeriodQuery; onClose: () => void }) {
  const today = businessDate(new Date())
  const { data: known } = useQuery(expensesQuery(query))
  const { can, has } = useUser()
  const drawer = useQuery({ ...cashQuery, enabled: can('cash.manage') })
  const form = useForm<ExpenseForm>({
    resolver: zodResolver(expenseSchema), defaultValues: { clientRef: newRef(), category: '', amountMillimes: blank, date: today, description: '', fromDrawer: false }
  })
  const { error, setError, mutation } = useSave((values: ExpenseForm) => call(api.expenses.create(values)), 'Dépense enregistrée', onClose)
  const { errors } = form.formState
  return (
    <EditSheet
      title="Nouvelle dépense" description="Ce que la boutique paie en dehors du stock : loyer, salaires, électricité, transport."
      error={error} pending={mutation.isPending} submitLabel="Enregistrer la dépense" onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['category', 'amountMillimes', 'date', 'description'])) })
      })}
    >
      <Field label="Catégorie" error={errors.category?.message} hint="Reprenez le même nom chaque mois pour comparer.">
        {(props) => <Input {...props} list="expense-categories" autoComplete="off" autoFocus {...form.register('category')} />}
      </Field>
      <datalist id="expense-categories">{known?.categories.map((name) => <option key={name} value={name} />)}</datalist>
      <div className="grid gap-5 sm:grid-cols-2">
        <AmountField control={form.control} name="amountMillimes" kind="money" label="Montant" />
        <Field label="Date" error={errors.date?.message}>{(props) => <Input {...props} type="date" max={today} {...form.register('date')} />}</Field>
      </div>
      <Field label="Description" optional error={errors.description?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('description')} />}
      </Field>
      {has('cash') && (drawer.data && !drawer.data.open
        ? <p className="text-[0.8rem] text-muted-foreground">Payée avec l'argent du tiroir ? Ouvrez d'abord la caisse.</p>
        : <ToggleField control={form.control} name="fromDrawer" label="Payée avec l'argent de la caisse" hint="Le montant est retiré de ce que le tiroir devrait contenir ce soir." />)}
    </EditSheet>
  )
}
