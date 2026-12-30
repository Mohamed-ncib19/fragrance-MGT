import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { FlaskConical, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { formatQuantity } from '@shared/quantity'
import { nameKey } from '@shared/text'
import type { StockItem, StockKind } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { KIND_LABELS } from '@/lib/labels'
import { useUser } from '@/lib/session'
import { refreshShop, stockQuery } from '@/lib/shop'
import { DeleteButton, DeleteDialog } from '@/components/delete-dialog'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { SearchInput, StockBadge } from '@/components/shop'
import { StockDialog } from '@/components/stock-dialog'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ItemSheet, PrepareSheet, SuppliersSheet } from './stock-forms'

const ORDER: StockKind[] = ['perfume', 'concentrate', 'alcohol', 'ingredient', 'bottle', 'packaging']

type Open = { kind: 'prepare' | 'suppliers' | 'new' } | { kind: 'edit' | 'stock' | 'delete'; item: StockItem }

/** What the perfumes are made and packed with. The perfumes have their own screen. */
export function StockPage() {
  const user = useUser()
  const items = useQuery(stockQuery)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Open | null>(null)
  const close = (): void => setOpen(null)
  const settled = { onSuccess: refreshShop, onError: (error: unknown) => void toast.error(errorMessage(error)) }
  const reactivate = useMutation({ mutationFn: ({ id }: StockItem) => call(api.stock.setItemActive({ id, isActive: true })), ...settled })
  const remove = useMutation({ mutationFn: ({ id }: StockItem) => call(api.stock.removeItem({ id })), ...settled })
  // Those who may not open the perfumes still see their quantities here.
  const listed = items.data
    ?.filter((item) => item.kind !== 'perfume' || !user.can('products.view'))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.name.localeCompare(b.name, 'fr'))
  const shown = listed?.filter((item) => nameKey(`${item.name} ${KIND_LABELS[item.kind]}`).includes(nameKey(search)))
  const canCreate = user.can('stock.create') && user.has('supplies')
  const canMove = user.can('stock.create') || user.can('stock.adjust')
  const add = canCreate && <Button onClick={() => setOpen({ kind: 'new' })}><Plus />Ajouter un article</Button>
  return (
    <>
      <PageHeader
        title="Fournitures" description="Ce qui vous sert à préparer et à emballer : concentrés, alcool, flacons vides, boîtes."
        actions={canCreate && (
          <>
            <Button variant="ghost" onClick={() => setOpen({ kind: 'suppliers' })}>Mes fournisseurs</Button>
            <Button data-guide="prepare" variant="outline" onClick={() => setOpen({ kind: 'prepare' })}><FlaskConical />Préparer un parfum</Button>
            <span data-guide="add-supply">{add}</span>
          </>
        )}
      />
      <Panel>
        {!!listed?.length && (
          <div className="border-b px-5 py-3">
            <SearchInput value={search} onChange={setSearch} label="Rechercher un article" placeholder="Nom ou type" />
          </div>
        )}
        {items.isPending && <ListSkeleton rows={6} />}
        {items.isError && <ErrorState error={items.error} onRetry={() => void items.refetch()} />}
        {listed?.length === 0 && (
          <EmptyState title="Rien ici, et ce n'est pas obligatoire" description="Vous pouvez vendre sans remplir cet écran. Il sert si vous voulez aussi compter vos concentrés, vos flacons vides ou vos boîtes." action={add} />
        )}
        {!!listed?.length && shown?.length === 0 && <EmptyState title="Aucun article trouvé" description="Essayez une partie du nom ou le type." />}
        {shown && shown.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Article</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>En stock</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="py-3 pl-5 text-base font-medium">{item.name}</TableCell>
                  <TableCell className="text-muted-foreground">{KIND_LABELS[item.kind]}</TableCell>
                  <TableCell>
                    <span className="mr-3 text-base font-medium">{formatQuantity(item.quantityMilli, item.unit)}</span>
                    {!item.isActive ? <StatusBadge tone="neutral">Inactif</StatusBadge> : item.status !== 'ok' && <StockBadge status={item.status} />}
                  </TableCell>
                  <TableCell className="pr-4">
                    <div data-guide="stock-row" className="ml-auto flex w-fit items-center gap-1.5">
                      {item.isActive
                        ? canMove && <Button variant="outline" size="sm" aria-label={`Changer le stock de ${item.name}`} onClick={() => setOpen({ kind: 'stock', item })}>Changer le stock</Button>
                        : canCreate && <Button variant="outline" size="sm" aria-label={`Réactiver ${item.name}`} disabled={reactivate.isPending} onClick={() => reactivate.mutate(item)}>Réactiver</Button>}
                      {canCreate && item.kind !== 'perfume' && (
                        <>
                          <Button variant="outline" size="sm" aria-label={`Modifier ${item.name}`} onClick={() => setOpen({ kind: 'edit', item })}>Modifier</Button>
                          <DeleteButton name={item.name} disabled={remove.isPending} onClick={() => setOpen({ kind: 'delete', item })} />
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {open?.kind === 'stock' && <StockDialog item={open.item} onClose={close} />}
      {open?.kind === 'prepare' && <PrepareSheet items={items.data ?? []} onClose={close} />}
      {open?.kind === 'suppliers' && <SuppliersSheet onClose={close} />}
      {open?.kind === 'new' && <ItemSheet onClose={close} />}
      {open?.kind === 'edit' && <ItemSheet item={open.item} onClose={close} />}
      {open?.kind === 'delete' && (
        <DeleteDialog name={open.item.name} onClose={close} onDelete={() => remove.mutate(open.item)}>
          <p>Cette suppression est définitive.{open.item.quantityMilli > 0 && ` Ce qui reste, ${formatQuantity(open.item.quantityMilli, open.item.unit)}, sort du stock.`}</p>
          <p>L'historique du stock garde ses mouvements.</p>
        </DeleteDialog>
      )}
    </>
  )
}
