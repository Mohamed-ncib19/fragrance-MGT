import { useState, type ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { ArrowLeftRight, Banknote, LockOpen } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import type { z } from 'zod'
import { cashMoveSchema, closeCashSchema, openCashSchema } from '@shared/schemas'
import type { CashSession, CashState } from '@shared/types'
import { api, call, showFieldErrors } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useUser } from '@/lib/session'
import { cashQuery, newRef } from '@/lib/shop'
import { blank, useSave } from '@/lib/use-save'
import { AmountField } from '@/components/amount-field'
import { EditSheet } from '@/components/edit-sheet'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { Field } from '@/components/form'
import { SelectField } from '@/components/select-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

type Open = NonNullable<CashState['open']>

/** Money missing or left over, written the same way everywhere. */
function Difference({ value }: { value: number }) {
  const { money } = useFormat()
  if (value === 0) return <StatusBadge tone="success">Juste</StatusBadge>
  return <StatusBadge tone={value < 0 ? 'danger' : 'warning'}>{value < 0 ? `Manque ${money(-value)}` : `Trop ${money(value)}`}</StatusBadge>
}

export function CashPage() {
  const user = useUser()
  const canCount = user.can('cash.manage')
  const state = useQuery({ ...cashQuery, enabled: canCount })
  const [sheet, setSheet] = useState<'open' | 'close' | 'move' | null>(null)
  const close = (): void => setSheet(null)
  const open = state.data?.open
  return (
    <>
      <PageHeader
        title="Caisse" description="Les espèces du tiroir : ce que vous y mettez le matin, ce que vous y comptez le soir."
        actions={open && (
          <>
            {user.can('finance.manage') && <Button variant="outline" onClick={() => setSheet('move')}><ArrowLeftRight />Ajouter ou retirer</Button>}
            <Button onClick={() => setSheet('close')}><Banknote />Compter et fermer</Button>
          </>
        )}
      />
      {canCount && (
        <Panel guide="cash">
          {state.isPending && <ListSkeleton rows={3} />}
          {state.isError && <ErrorState error={state.error} onRetry={() => void state.refetch()} />}
          {state.data && !open && <ClosedDrawer expected={state.data.expectedOpening} onOpen={() => setSheet('open')} />}
          {open && <OpenDrawer open={open} />}
        </Panel>
      )}
      {user.can('finance.view') && <History />}
      {sheet === 'open' && <OpenSheet expected={state.data?.expectedOpening ?? null} onClose={close} />}
      {sheet === 'close' && open && <CloseSheet open={open} onClose={close} />}
      {sheet === 'move' && open && <MoveSheet expected={open.expectedMillimes} onClose={close} />}
    </>
  )
}

function ClosedDrawer({ expected, onOpen }: { expected: number | null; onOpen: () => void }) {
  const { money } = useFormat()
  return (
    <div className="flex flex-wrap items-center gap-5 p-6">
      <Banknote className="size-9 shrink-0 text-gold" />
      <div className="min-w-64 flex-1">
        <h2 className="text-lg font-semibold">La caisse est fermée</h2>
        <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">
          Comptez les espèces du tiroir avant la première vente. {expected !== null && `Depuis la dernière fermeture, il devrait contenir ${money(expected)}.`}
        </p>
      </div>
      <Button onClick={onOpen}><LockOpen />Ouvrir la caisse</Button>
    </div>
  )
}

function OpenDrawer({ open }: { open: Open }) {
  const { money, moment } = useFormat()
  const { flows, expectedMillimes } = open
  const row = (label: string, value: ReactNode, strong = false) => (
    <div className={cn('flex items-baseline justify-between gap-4', strong && 'border-t pt-3 text-base font-semibold')}><dt className={strong ? '' : 'text-muted-foreground'}>{label}</dt><dd>{value}</dd></div>
  )
  return (
    <div className="grid gap-x-12 gap-y-6 p-6 md:grid-cols-2">
      <div>
        <StatusBadge tone="success">Ouverte</StatusBadge>
        <h2 className="mt-3 text-lg font-semibold">Depuis le {moment(open.openedAt)}</h2>
        <p className="mt-1 text-sm text-muted-foreground">Par {open.openedByName}, avec {money(open.openingMillimes)} dans le tiroir.</p>
        <p className="mt-4 max-w-[48ch] text-sm">Le soir, comptez les espèces et indiquez le total. L'écart est enregistré tel quel, sans rien corriger.</p>
      </div>
      {flows && expectedMillimes !== null && (
        <dl className="grid content-start gap-2 text-sm">
          {row('Au matin', money(open.openingMillimes))}
          {row('Ventes', `+ ${money(flows.sales)}`)}
          {flows.refunds > 0 && row('Remboursements', `− ${money(flows.refunds)}`)}
          {flows.entries > 0 && row('Ajouts', `+ ${money(flows.entries)}`)}
          {flows.withdrawals > 0 && row('Retraits', `− ${money(flows.withdrawals)}`)}
          {flows.expenses > 0 && row('Dépenses payées par la caisse', `− ${money(flows.expenses)}`)}
          {row('Le tiroir devrait contenir', money(expectedMillimes), true)}
        </dl>
      )}
    </div>
  )
}

function History() {
  const { money, day } = useFormat()
  const sessions = useInfiniteQuery({
    queryKey: ['cash-sessions'],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => call(api.cash.sessions({ ...(pageParam && { beforeId: pageParam }) })),
    getNextPageParam: (page) => page.nextBeforeId
  })
  const entries = sessions.data?.pages.flatMap((page) => page.entries)
  const people = (s: CashSession): string => (s.closedByName && s.closedByName !== s.openedByName ? `${s.openedByName}, puis ${s.closedByName}` : s.openedByName)
  return (
    <Panel guide="cash-history">
      <h2 className="border-b px-5 py-4 text-lg font-semibold">Comptages</h2>
      {sessions.isPending && <ListSkeleton rows={6} />}
      {sessions.isError && <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />}
      {entries?.length === 0 && <EmptyState title="Aucun comptage pour le moment" description="Chaque ouverture et chaque fermeture de la caisse apparaîtra ici, avec son écart." />}
      {!!entries?.length && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Jour</TableHead>
              <TableHead>Par</TableHead>
              <TableHead className="text-right">Au matin</TableHead>
              <TableHead className="text-right">Attendu</TableHead>
              <TableHead className="text-right">Compté</TableHead>
              <TableHead className="text-right">Laissé</TableHead>
              <TableHead className="pr-5 text-right">Écart</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="py-3 pl-5 font-medium">{day(s.businessDate)}</TableCell>
                <TableCell className="whitespace-normal">
                  {people(s)}
                  {!!s.openingDifference && (
                    <p className="text-xs text-muted-foreground">À l'ouverture : {money(Math.abs(s.openingDifference))} de {s.openingDifference < 0 ? 'moins' : 'plus'} que prévu</p>
                  )}
                  {s.note && <p className="text-xs whitespace-pre-line text-muted-foreground">{s.note}</p>}
                </TableCell>
                <TableCell className="text-right">{money(s.openingMillimes)}</TableCell>
                <TableCell className="text-right">{money(s.expectedMillimes)}</TableCell>
                <TableCell className="text-right">{s.countedMillimes === null ? '—' : money(s.countedMillimes)}</TableCell>
                <TableCell className="text-right">{s.leftMillimes === null ? '—' : money(s.leftMillimes)}</TableCell>
                <TableCell className="pr-5 text-right">{s.differenceMillimes === null ? <StatusBadge tone="neutral">En cours</StatusBadge> : <Difference value={s.differenceMillimes} />}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {sessions.hasNextPage && (
        <div className="border-t p-3 text-center">
          <Button variant="ghost" disabled={sessions.isFetchingNextPage} onClick={() => void sessions.fetchNextPage()}>Afficher les comptages plus anciens</Button>
        </div>
      )}
    </Panel>
  )
}

type OpenForm = z.input<typeof openCashSchema>

function OpenSheet({ expected, onClose }: { expected: number | null; onClose: () => void }) {
  const { money } = useFormat()
  const form = useForm<OpenForm>({ resolver: zodResolver(openCashSchema), defaultValues: { clientRef: newRef(), openingMillimes: blank, note: '' } })
  const { error, setError, mutation } = useSave((values: OpenForm) => call(api.cash.open(values)), 'Caisse ouverte', onClose)
  const counted = useWatch({ control: form.control, name: 'openingMillimes' })
  const gap = expected !== null && Number.isFinite(counted) && counted !== null ? counted - expected : 0
  return (
    <EditSheet
      title="Ouvrir la caisse" description="Comptez ce que contient le tiroir maintenant."
      error={error} pending={mutation.isPending} submitLabel="Ouvrir la caisse" onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['openingMillimes', 'note'])) })
      })}
    >
      <AmountField
        control={form.control} name="openingMillimes" kind="money" label="Espèces dans le tiroir" autoFocus
        {...(expected !== null && { hint: `Prévu : ${money(expected)}` })}
      />
      {gap !== 0 && <p className="text-sm">{money(Math.abs(gap))} de {gap < 0 ? 'moins' : 'plus'} que prévu. Vous pouvez ouvrir quand même : l'écart sera noté.</p>}
      <NoteField error={form.formState.errors.note?.message} {...form.register('note')} />
    </EditSheet>
  )
}

function NoteField({ error, ...input }: { error: string | undefined } & React.ComponentProps<typeof Input>) {
  return <Field label="Note" optional error={error}>{(props) => <Input autoComplete="off" {...props} {...input} />}</Field>
}

type CloseForm = z.input<typeof closeCashSchema>

function CloseSheet({ open, onClose }: { open: Open; onClose: () => void }) {
  const { money } = useFormat()
  const form = useForm<CloseForm>({ resolver: zodResolver(closeCashSchema), defaultValues: { id: open.id, countedMillimes: blank, leftMillimes: blank, note: '' } })
  const { error, setError, mutation } = useSave(
    (values: CloseForm) => call(api.cash.close(values)),
    ({ differenceMillimes: gap }) =>
      gap === null ? 'Caisse fermée' : gap === 0 ? 'Caisse fermée, le compte est juste' : `Caisse fermée, ${money(Math.abs(gap))} ${gap < 0 ? 'manquants' : 'en trop'}`,
    onClose
  )
  const [counted, left] = useWatch({ control: form.control, name: ['countedMillimes', 'leftMillimes'] })
  const known = (value: number | null): value is number => value !== null && Number.isFinite(value)
  return (
    <EditSheet
      title="Compter et fermer la caisse" description="Une fois fermé, un comptage ne se modifie plus."
      error={error} pending={mutation.isPending} submitLabel="Fermer la caisse" onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['countedMillimes', 'leftMillimes', 'note'])) })
      })}
    >
      <AmountField control={form.control} name="countedMillimes" kind="money" label="Espèces comptées" hint="Tout ce que contient le tiroir, billets et pièces." autoFocus />
      {open.expectedMillimes !== null && (
        <div className="flex items-center justify-between rounded-lg bg-muted px-4 py-3 text-sm">
          <span>Attendu : {money(open.expectedMillimes)}</span>
          {known(counted) && <Difference value={counted - open.expectedMillimes} />}
        </div>
      )}
      <AmountField
        control={form.control} name="leftMillimes" kind="money" label="Laissé dans le tiroir pour demain"
        hint={known(counted) && known(left) && left <= counted ? `Vous emportez ${money(counted - left)}.` : 'Le reste va à la banque ou au coffre.'}
      />
      <NoteField error={form.formState.errors.note?.message} {...form.register('note')} />
    </EditSheet>
  )
}

type MoveForm = z.input<typeof cashMoveSchema>

function MoveSheet({ expected, onClose }: { expected: number | null; onClose: () => void }) {
  const { money } = useFormat()
  const form = useForm<MoveForm>({ resolver: zodResolver(cashMoveSchema), defaultValues: { clientRef: newRef(), direction: 'out', amountMillimes: blank, reason: '' } })
  const { error, setError, mutation } = useSave((values: MoveForm) => call(api.cash.move(values)), 'Mouvement de caisse enregistré', onClose)
  return (
    <EditSheet
      title="Ajouter ou retirer des espèces"
      description={expected === null ? 'Sans que ce soit une vente ou une dépense.' : `Le tiroir devrait contenir ${money(expected)}.`}
      error={error} pending={mutation.isPending} submitLabel="Enregistrer" onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['amountMillimes', 'reason'])) })
      })}
    >
      <SelectField
        control={form.control} name="direction" label="Mouvement"
        options={[{ value: 'out', label: 'Retirer du tiroir (banque, coffre)' }, { value: 'in', label: 'Ajouter au tiroir (monnaie)' }]}
      />
      <AmountField control={form.control} name="amountMillimes" kind="money" label="Montant" />
      <Field label="Raison" error={form.formState.errors.reason?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('reason')} />}
      </Field>
      <p className="text-[0.8rem] text-muted-foreground">Pour un achat payé avec l'argent du tiroir, enregistrez plutôt une dépense dans Finances.</p>
    </EditSheet>
  )
}
