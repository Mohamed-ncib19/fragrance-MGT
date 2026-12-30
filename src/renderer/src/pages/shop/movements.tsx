import { useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { formatQuantity } from '@shared/quantity'
import { MOVEMENT_TYPES } from '@shared/schemas'
import type { MovementType } from '@shared/types'
import { api, call } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { MOVEMENT_LABELS } from '@/lib/labels'
import { stockScreen } from '@/lib/navigation'
import { seesCosts, useUser } from '@/lib/session'
import { stockQuery } from '@/lib/shop'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { Field } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function MovementsPage() {
  const [params, setParams] = useSearchParams()
  const itemId = Number(params.get('article')) || null
  const user = useUser()
  const showsCosts = seesCosts(user)
  const { day, money } = useFormat()
  const items = useQuery(stockQuery)
  const [type, setType] = useState<MovementType | 'all'>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const movements = useInfiniteQuery({
    queryKey: ['movements', itemId, type, from, to],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      call(
        api.stock.movements({
          ...(itemId && { itemId }), ...(type !== 'all' && { type }), ...(from && { from }), ...(to && { to }), ...(pageParam && { beforeId: pageParam })
        })
      ),
    getNextPageParam: (page) => page.nextBeforeId
  })
  const entries = movements.data?.pages.flatMap((page) => page.entries)
  return (
    <>
      <Button variant="ghost" size="sm" className="-mb-3 -ml-2 justify-self-start text-muted-foreground" asChild><Link to={stockScreen(user)}><ArrowLeft />Stock</Link></Button>
      <PageHeader title="Historique du stock" description="Tout ce qui est entré et sorti. Un mouvement ne se modifie pas : une erreur se corrige par un nouveau mouvement." />
      <Panel>
        <div className="flex flex-wrap gap-4 border-b px-5 py-3">
          <Field label="Article" className="w-56">
            {(props) => (
              <Select value={itemId ? String(itemId) : 'all'} onValueChange={(value) => setParams(value === 'all' ? {} : { article: value }, { replace: true })}>
                <SelectTrigger {...props}><SelectValue /></SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="all">Tous les articles</SelectItem>
                  {items.data?.map((item) => <SelectItem key={item.id} value={String(item.id)}>{item.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Type" className="w-52">
            {(props) => (
              <Select value={type} onValueChange={(value) => setType(value as MovementType | 'all')}>
                <SelectTrigger {...props}><SelectValue /></SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="all">Tous les types</SelectItem>
                  {MOVEMENT_TYPES.map((t) => <SelectItem key={t} value={t}>{MOVEMENT_LABELS[t]}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Du">
            {(props) => <Input {...props} type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />}
          </Field>
          <Field label="Au">
            {(props) => <Input {...props} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />}
          </Field>
        </div>
        {movements.isPending && <ListSkeleton rows={8} />}
        {movements.isError && <ErrorState error={movements.error} onRetry={() => void movements.refetch()} />}
        {entries?.length === 0 && <EmptyState title="Aucun mouvement" description="Rien n'est enregistré pour ces critères. Élargissez la période ou choisissez un autre article." />}
        {entries && entries.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Date</TableHead>
                <TableHead>Article</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Quantité</TableHead>
                {showsCosts && <TableHead className="text-right">Coût</TableHead>}
                <TableHead>Raison</TableHead>
                <TableHead className="pr-5">Par</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="py-3 pl-5">{day(m.businessDate)}</TableCell>
                  <TableCell className="font-medium">{m.itemName}</TableCell>
                  <TableCell>
                    <StatusBadge tone={m.type === 'adjustment' ? 'warning' : m.quantityMilli > 0 ? 'success' : 'danger'}>{MOVEMENT_LABELS[m.type]}</StatusBadge>
                  </TableCell>
                  <TableCell className="text-right font-medium">{m.quantityMilli > 0 && '+'}{formatQuantity(m.quantityMilli, m.unit)}</TableCell>
                  {showsCosts && <TableCell className="text-right">{m.costMillimes === null ? '—' : money(m.costMillimes)}</TableCell>}
                  <TableCell className="max-w-64 truncate" title={m.reason}>{m.reason || '—'}{m.type === 'purchase' && m.source && `, ${m.source}`}</TableCell>
                  <TableCell className="pr-5">{m.userName}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {movements.hasNextPage && (
          <div className="border-t p-3 text-center">
            <Button variant="ghost" disabled={movements.isFetchingNextPage} onClick={() => void movements.fetchNextPage()}>Afficher les mouvements plus anciens</Button>
          </div>
        )}
      </Panel>
    </>
  )
}
