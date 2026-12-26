import { useState, type ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { Plus, ReceiptText, TrendingUp, Wallet } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import type { z } from 'zod'
import { businessDate } from '@shared/dates'
import { JOURNAL_KINDS, expenseSchema, type PeriodQuery } from '@shared/schemas'
import type { Expense, FinanceSummary, JournalEntry, JournalKind } from '@shared/types'
import { api, call, errorMessage, showFieldErrors } from '@/lib/api'
import { plural, useFormat } from '@/lib/format'
import { JOURNAL_LABELS } from '@/lib/labels'
import { useUser } from '@/lib/session'
import { cashQuery, expensesQuery, financeQuery, newRef, refreshShop } from '@/lib/shop'
import { blank, useSave } from '@/lib/use-save'
import { AmountField } from '@/components/amount-field'
import { EditSheet } from '@/components/edit-sheet'
import { ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { Delta, RankedBars, Stat, Views } from '@/components/figures'
import { Field } from '@/components/form'
import { longKey, usePeriod } from '@/components/period'
import { ToggleField } from '@/components/toggle-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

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
  const { current, previous, expensesByCategory, purchases } = summary.data
  return (
    <>
      <div data-guide="finance-result" className="grid gap-4 md:grid-cols-3">
        <Stat
          icon={TrendingUp} label="Chiffre d'affaires" value={money(current.revenueMillimes)}
          delta={<Delta now={current.revenueMillimes} before={previous.revenueMillimes} />} note={plural(current.saleCount, 'vente')}
        />
        <Stat
          icon={ReceiptText} label="Dépenses" value={money(current.expensesMillimes)}
          delta={<Delta now={current.expensesMillimes} before={previous.expensesMillimes} upIsGood={false} />}
          note={current.expensesMillimes === 0 ? 'Aucune enregistrée' : undefined}
        />
        <Stat
          icon={Wallet} label="Bénéfice net" value={current.netProfitMillimes === null ? 'À compléter' : money(current.netProfitMillimes)}
          delta={<Delta now={current.netProfitMillimes} before={previous.netProfitMillimes} />} note={current.netProfitMillimes === null ? 'Il manque des coûts' : undefined}
        />
      </div>
      {current.uncostedBottles > 0 && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-gold/40 bg-accent px-5 py-3.5 text-sm">
          <span className="min-w-64 flex-1">
            {plural(current.uncostedBottles, 'flacon vendu', 'flacons vendus')} sans coût connu : le bénéfice ne peut pas être calculé. Indiquez ce que ces parfums vous reviennent, les ventes passées seront complétées.
          </span>
          {canFix && <Button size="sm" variant="outline" asChild><Link to="/parfums">Indiquer les coûts</Link></Button>}
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          <Statement summary={summary.data} />
          {expensesByCategory.length > 0 && (
            <Panel className="grid gap-4 p-5">
              <h2 className="text-lg font-semibold">Où va l'argent</h2>
              <RankedBars rows={expensesByCategory.map((c) => ({ key: c.category, label: c.category, value: c.amountMillimes, text: money(c.amountMillimes) }))} />
            </Panel>
          )}
        </div>
        <Panel>
          <div className="flex items-center justify-between gap-4 border-b px-5 py-3">
            <h2 className="text-lg font-semibold">Dernières opérations</h2>
            <Button variant="ghost" size="sm" onClick={onShowAll}>Voir tout</Button>
          </div>
          {recent.isPending && <ListSkeleton rows={4} />}
          {recent.isError && <ErrorState error={recent.error} onRetry={() => void recent.refetch()} />}
          {recent.data?.entries.length === 0 && <EmptyState title="Aucune opération sur cette période" description="Les ventes, les dépenses et les achats de stock apparaîtront ici." />}
          {!!recent.data?.entries.length && <ul className="divide-y">{recent.data.entries.map((entry, i) => <Operation key={i} entry={entry} />)}</ul>}
        </Panel>
      </div>
      {purchases.totalMillimes > 0 && (
        <p className="text-sm text-muted-foreground">
          Achats de stock sur la période : {money(purchases.totalMillimes)}
          {purchases.unpriced > 0 && `, sans compter ${plural(purchases.unpriced, 'entrée')} sans prix`}. Ils ne sont pas retirés du bénéfice : le coût d'un parfum compte le jour où il est vendu.
        </p>
      )}
      <Buckets summary={summary.data} />
    </>
  )
}

function Statement({ summary }: { summary: FinanceSummary }) {
  const { money } = useFormat()
  const { current: c } = summary
  const hasVat = c.vatMillimes !== 0
  const line = (label: string, value: number | null, sign: '' | '−' = '', strong = false) => (
    <div className={cn('flex items-baseline justify-between gap-4 px-5 py-2.5', strong && 'bg-muted/60 font-semibold')}>
      <dt>{label}</dt>
      <dd className="text-right">{value === null ? <span className="font-normal text-muted-foreground">Coûts à compléter</span> : <>{sign && value !== 0 && `${sign} `}{money(value)}</>}</dd>
    </div>
  )
  return (
    <Panel className="overflow-hidden">
      <h2 className="border-b px-5 py-4 text-lg font-semibold">De la vente au bénéfice</h2>
      <dl className="py-1.5 text-sm">
        {line('Ventes', c.salesMillimes)}
        {line('Remboursements', c.refundsMillimes, '−')}
        {line("Chiffre d'affaires", c.revenueMillimes, '', true)}
        {hasVat && line('TVA comprise dans les prix', c.vatMillimes, '−')}
        {line('Coût des parfums vendus', c.costMillimes, '−')}
        {line('Marge', c.grossProfitMillimes, '', true)}
        {line('Dépenses', c.expensesMillimes, '−')}
        {line('Bénéfice net', c.netProfitMillimes, '', true)}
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

function Buckets({ summary }: { summary: FinanceSummary }) {
  const { money } = useFormat()
  const rows = summary.buckets.filter((b) => b.saleCount > 0 || b.netRevenueMillimes !== 0 || b.expensesMillimes !== 0).reverse()
  const byDay = summary.unit === 'day'
  if (rows.length === 0) return null
  return (
    <Panel>
      <h2 className="border-b px-5 py-4 text-lg font-semibold">{byDay ? 'Jour par jour' : 'Mois par mois'}</h2>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-5">{byDay ? 'Jour' : 'Mois'}</TableHead>
            <TableHead className="text-right">Ventes</TableHead>
            <TableHead className="text-right">{summary.current.vatMillimes === 0 ? "Chiffre d'affaires" : "Chiffre d'affaires hors TVA"}</TableHead>
            <TableHead className="text-right">Coût des parfums</TableHead>
            <TableHead className="text-right">Dépenses</TableHead>
            <TableHead className="pr-5 text-right">Bénéfice net</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((b) => (
            <TableRow key={b.key}>
              <TableCell className="py-3 pl-5 font-medium first-letter:uppercase">{longKey(b.key, summary.unit)}</TableCell>
              <TableCell className="text-right">{b.saleCount}</TableCell>
              <TableCell className="text-right">{money(b.netRevenueMillimes)}</TableCell>
              <TableCell className="text-right">{b.costMillimes === null ? '—' : money(b.costMillimes)}</TableCell>
              <TableCell className="text-right">{money(b.expensesMillimes)}</TableCell>
              <TableCell className={cn('pr-5 text-right font-medium', (b.netProfitMillimes ?? 0) < 0 && 'text-destructive')}>{b.netProfitMillimes === null ? '—' : money(b.netProfitMillimes)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  )
}

function Operation({ entry }: { entry: JournalEntry }) {
  const { money, day } = useFormat()
  const canOpen = useUser().can('sales.view')
  const label: ReactNode = entry.saleId !== null && canOpen
    ? <Link to={`/ventes/${entry.saleId}`} className="underline-offset-4 hover:underline">{entry.label}</Link>
    : entry.label
  const isIn = entry.amountMillimes > 0
  return (
    <li className="flex items-center gap-4 px-5 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{label}</p>
        <p className="text-muted-foreground">{JOURNAL_LABELS[entry.kind]}, {day(entry.businessDate)}</p>
      </div>
      <span className={cn('shrink-0 font-medium', isIn && 'text-success')}>{isIn ? '+' : '−'} {money(Math.abs(entry.amountMillimes))}</span>
    </li>
  )
}

function Journal({ query }: { query: PeriodQuery }) {
  const [kind, setKind] = useState<JournalKind | 'all'>('all')
  const journal = useInfiniteQuery({
    queryKey: ['journal', query, kind],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => call(api.finance.journal({ ...query, offset: pageParam, ...(kind !== 'all' && { kind }) })),
    getNextPageParam: (page, pages) => (page.hasMore ? pages.reduce((n, p) => n + p.entries.length, 0) : null)
  })
  const entries = journal.data?.pages.flatMap((page) => page.entries)
  return (
    <Panel>
      <div className="border-b px-5 py-3">
        <Select value={kind} onValueChange={(value) => setKind(value as JournalKind | 'all')}>
          <SelectTrigger aria-label="Type d'opération" className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="all">Toutes les opérations</SelectItem>
            {JOURNAL_KINDS.map((k) => <SelectItem key={k} value={k}>{JOURNAL_LABELS[k]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {journal.isPending && <ListSkeleton rows={8} />}
      {journal.isError && <ErrorState error={journal.error} onRetry={() => void journal.refetch()} />}
      {entries?.length === 0 && <EmptyState title="Aucune opération sur cette période" description="Choisissez une autre période ou un autre type d'opération." />}
      {!!entries?.length && <ul className="divide-y">{entries.map((entry, i) => <Operation key={i} entry={entry} />)}</ul>}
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
  const [cancelling, setCancelling] = useState<Expense | null>(null)
  const cancel = useMutation({
    mutationFn: ({ id }: Expense) => call(api.expenses.cancel({ id })),
    onSuccess: () => {
      refreshShop()
      toast.success('Dépense annulée')
    },
    onError: (error) => toast.error(errorMessage(error))
  })
  return (
    <>
      <Panel>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b px-5 py-4">
          <p className="text-sm text-muted-foreground">Loyer, salaires, factures… Les achats de parfum et de flacons s'enregistrent dans Stock.</p>
          {expenses.data && <p className="font-semibold">Total : {money(expenses.data.totalMillimes)}</p>}
        </div>
        {expenses.isPending && <ListSkeleton rows={6} />}
        {expenses.isError && <ErrorState error={expenses.error} onRetry={() => void expenses.refetch()} />}
        {expenses.data?.entries.length === 0 && <EmptyState title="Aucune dépense sur cette période" description="Une dépense enregistrée est retirée du bénéfice à la date que vous indiquez." />}
        {!!expenses.data?.entries.length && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Date</TableHead>
                <TableHead>Catégorie</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Enregistrée par</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead className="pr-5"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.data.entries.map((e) => (
                <TableRow key={e.id} className={cn(e.isCancelled && 'text-muted-foreground')}>
                  <TableCell className="py-3 pl-5">{day(e.businessDate)}</TableCell>
                  <TableCell className="font-medium">{e.category}</TableCell>
                  <TableCell className="whitespace-normal">
                    {e.description || '—'}
                    {e.fromDrawer && <p className="text-xs text-muted-foreground">Payée avec la caisse</p>}
                  </TableCell>
                  <TableCell>{e.userName}</TableCell>
                  <TableCell className={cn('text-right font-medium', e.isCancelled && 'line-through')}>{money(e.amountMillimes)}</TableCell>
                  <TableCell className="pr-5 text-right">
                    {e.isCancelled ? <StatusBadge tone="neutral">Annulée</StatusBadge>
                      : canManage && <Button variant="ghost" size="sm" aria-label={`Annuler la dépense ${e.category} du ${day(e.businessDate)}`} onClick={() => setCancelling(e)}>Annuler</Button>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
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
  const drawer = useQuery({ ...cashQuery, enabled: useUser().can('cash.manage') })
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
      {drawer.data && !drawer.data.open
        ? <p className="text-[0.8rem] text-muted-foreground">Payée avec l'argent du tiroir ? Ouvrez d'abord la caisse.</p>
        : <ToggleField control={form.control} name="fromDrawer" label="Payée avec l'argent de la caisse" hint="Le montant est retiré de ce que le tiroir devrait contenir ce soir." />}
    </EditSheet>
  )
}
