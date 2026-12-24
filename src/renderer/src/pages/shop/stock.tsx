import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { FlaskConical, MoreHorizontal, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { formatQuantity } from '@shared/quantity'
import { nameKey } from '@shared/text'
import type { StockItem, StockKind } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { KIND_LABELS } from '@/lib/labels'
import { useUser } from '@/lib/session'
import { refreshShop, stockQuery } from '@/lib/shop'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { SearchInput, StockBadge } from '@/components/shop'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { AdjustSheet, ItemSheet, PrepareSheet, ReceiveSheet, SuppliersSheet, WithdrawSheet } from './stock-forms'

const TABS: { key: string; label: string; kinds: StockKind[]; empty: string }[] = [
  { key: 'perfumes', label: 'Parfums', kinds: ['perfume'], empty: 'Les parfums créés dans « Parfums » apparaissent ici avec leur stock en millilitres.' },
  { key: 'ingredients', label: 'Ingrédients', kinds: ['concentrate', 'alcohol', 'ingredient'], empty: 'Ajoutez vos concentrés et votre alcool pour enregistrer vos préparations.' },
  { key: 'bottles', label: 'Flacons', kinds: ['bottle'], empty: 'Ajoutez vos flacons vides, ou activez leur suivi dans « Volumes des flacons ».' },
  { key: 'packaging', label: 'Emballages', kinds: ['packaging'], empty: 'Ajoutez vos coffrets, sacs et étiquettes.' }
]

type Open =
  | { kind: 'receive'; itemId?: number } | { kind: 'prepare' } | { kind: 'suppliers' } | { kind: 'new' }
  | { kind: 'edit' | 'adjust' | 'withdraw'; item: StockItem }

export function StockPage() {
  const user = useUser()
  const navigate = useNavigate()
  const items = useQuery(stockQuery)
  const [tab, setTab] = useState(TABS[0]!)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Open | null>(null)
  const close = (): void => setOpen(null)
  const setActive = useMutation({
    mutationFn: (item: StockItem) => call(api.stock.setItemActive({ id: item.id, isActive: !item.isActive })),
    onSuccess: refreshShop,
    onError: (error) => toast.error(errorMessage(error))
  })
  const inTab = items.data?.filter((i) => tab.kinds.includes(i.kind))
  const shown = inTab?.filter((i) => nameKey(i.name).includes(nameKey(search)))
  const canCreate = user.can('stock.create')
  const canAdjust = user.can('stock.adjust')
  const attention = (kinds: StockKind[]): number => items.data?.filter((i) => i.isActive && kinds.includes(i.kind) && i.status !== 'ok').length ?? 0
  const isPerfumes = tab.key === 'perfumes'
  return (
    <>
      <PageHeader
        title="Stock" description="Chaque quantité vient des mouvements enregistrés : entrées, préparations, ventes et corrections."
        actions={
          <>
            <Button variant="ghost" asChild><Link to="/stock/mouvements">Mouvements</Link></Button>
            {canCreate && (
              <>
                <Button variant="outline" onClick={() => setOpen({ kind: 'prepare' })}><FlaskConical />Préparer un parfum</Button>
                <Button onClick={() => setOpen({ kind: 'receive' })}><Plus />Entrée de stock</Button>
              </>
            )}
          </>
        }
      />
      <Panel>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b p-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Type d'article">
            {TABS.map((t) => (
              <Button key={t.key} size="sm" variant={t === tab ? 'default' : 'outline'} aria-pressed={t === tab} onClick={() => setTab(t)}>
                {t.label}
                {attention(t.kinds) > 0 && (
                  <span className="rounded-full bg-warning/15 px-1.5 text-xs text-warning in-data-[variant=default]:bg-gold in-data-[variant=default]:text-sidebar" title="Articles à réapprovisionner">
                    {attention(t.kinds)}
                  </span>
                )}
              </Button>
            ))}
          </div>
          <SearchInput value={search} onChange={setSearch} label="Rechercher un article" placeholder="Rechercher" className="max-w-56" />
          <div className="ml-auto flex gap-2">
            {canCreate && <Button variant="ghost" size="sm" onClick={() => setOpen({ kind: 'suppliers' })}>Fournisseurs</Button>}
            {canCreate && !isPerfumes && <Button variant="outline" size="sm" onClick={() => setOpen({ kind: 'new' })}><Plus />Nouvel article</Button>}
          </div>
        </div>
        {items.isPending && <ListSkeleton rows={8} />}
        {items.isError && <ErrorState error={items.error} onRetry={() => void items.refetch()} />}
        {inTab?.length === 0 && <EmptyState title="Rien à compter ici pour le moment" description={tab.empty} />}
        {!!inTab?.length && shown?.length === 0 && <EmptyState title="Aucun article trouvé" description="Essayez une partie du nom, ou un autre onglet." />}
        {shown && shown.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Article</TableHead>
                {tab.kinds.length > 1 && <TableHead>Type</TableHead>}
                <TableHead className="text-right">Quantité</TableHead>
                <TableHead className="text-right">Seuil d'alerte</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="py-3 pl-5 font-medium">{item.name}</TableCell>
                  {tab.kinds.length > 1 && <TableCell>{KIND_LABELS[item.kind]}</TableCell>}
                  <TableCell className="text-right">{formatQuantity(item.quantityMilli, item.unit)}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{item.thresholdMilli === null ? 'Aucun' : formatQuantity(item.thresholdMilli, item.unit)}</TableCell>
                  <TableCell>{item.isActive ? <StockBadge status={item.status} /> : <StatusBadge tone="neutral">Inactif</StatusBadge>}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions pour ${item.name}`}><MoreHorizontal /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-60">
                        {canCreate && <DropdownMenuItem onSelect={() => setOpen({ kind: 'receive', itemId: item.id })}>Entrée de stock</DropdownMenuItem>}
                        {canAdjust && <DropdownMenuItem onSelect={() => setOpen({ kind: 'adjust', item })}>Corriger après comptage</DropdownMenuItem>}
                        {canAdjust && <DropdownMenuItem onSelect={() => setOpen({ kind: 'withdraw', item })}>Perte ou utilisation</DropdownMenuItem>}
                        <DropdownMenuItem onSelect={() => navigate(`/stock/mouvements?article=${item.id}`)}>Voir les mouvements</DropdownMenuItem>
                        {canCreate && item.kind !== 'perfume' && (
                          <>
                            <DropdownMenuItem onSelect={() => setOpen({ kind: 'edit', item })}>Modifier</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setActive.mutate(item)}>{item.isActive ? 'Désactiver' : 'Réactiver'}</DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {open?.kind === 'receive' && <ReceiveSheet items={items.data ?? []} {...(open.itemId && { itemId: open.itemId })} onClose={close} />}
      {open?.kind === 'prepare' && <PrepareSheet items={items.data ?? []} onClose={close} />}
      {open?.kind === 'suppliers' && <SuppliersSheet onClose={close} />}
      {open?.kind === 'new' && <ItemSheet kind={tab.kinds[0]!} onClose={close} />}
      {open?.kind === 'edit' && <ItemSheet kind={open.item.kind} item={open.item} onClose={close} />}
      {open?.kind === 'adjust' && <AdjustSheet item={open.item} onClose={close} />}
      {open?.kind === 'withdraw' && <WithdrawSheet item={open.item} onClose={close} />}
    </>
  )
}
