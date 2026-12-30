import { useId, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { Plus } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import type { z } from 'zod'
import { businessDate } from '@shared/dates'
import { includedVat } from '@shared/pricing'
import { bottleSizeSchema, productSchema } from '@shared/schemas'
import { nameKey } from '@shared/text'
import type { BottleSize, ProductSummary, StockItem } from '@shared/types'
import { api, call, errorMessage, showFieldErrors } from '@/lib/api'
import { imageUrl, plural, useFormat, volume } from '@/lib/format'
import { seesCosts, settingsQuery, useUser } from '@/lib/session'
import { productsQuery, refreshShop, sizesQuery, stockQuery } from '@/lib/shop'
import { AmountField, AmountInput } from '@/components/amount-field'
import { DeleteButton, DeleteDialog } from '@/components/delete-dialog'
import { EditSheet } from '@/components/edit-sheet'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge, SubmitButton } from '@/components/feedback'
import { Field, FormError } from '@/components/form'
import { MoreFields } from '@/components/more-fields'
import { PerfumeImage, SearchInput, StockBadge } from '@/components/shop'
import { StockDialog } from '@/components/stock-dialog'
import { ToggleField } from '@/components/toggle-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { PrepareSheet } from './stock-forms'

type Open =
  | { kind: 'edit'; product?: ProductSummary; costs?: boolean } | { kind: 'sizes' }
  | { kind: 'stock' | 'prepare' | 'delete'; product: ProductSummary }

export function ProductsPage() {
  const user = useUser()
  const canManage = user.can('products.manage')
  const showsCosts = seesCosts(user) && user.can('finance.manage')
  const seesStock = user.can('stock.view')
  const canMove = seesStock && (user.can('stock.create') || user.can('stock.adjust'))
  const { money } = useFormat()
  const products = useQuery(productsQuery)
  const stock = useQuery({ ...stockQuery, enabled: seesStock })
  const [search, setSearch] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  // The home page and the point of sale open the right form directly.
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<Open | null>(canManage && params.has('nouveau') ? { kind: 'edit' } : null)
  const close = (): void => {
    setOpen(null)
    if (params.size > 0) setParams({}, { replace: true })
  }
  const done = (message: string) => ({
    onSuccess: () => {
      refreshShop()
      toast.success(message)
    },
    onError: (error: unknown) => void toast.error(errorMessage(error))
  })
  const setActive = useMutation({ mutationFn: ({ id, isActive }: ProductSummary) => call(api.products.setActive({ id, isActive: !isActive })) })
  const remove = useMutation({ mutationFn: ({ id }: ProductSummary) => call(api.products.remove({ id })) })
  const isLow = (p: ProductSummary): boolean => p.isActive && p.status !== 'ok'
  const low = products.data?.filter(isLow).length ?? 0
  const filtersLow = onlyLow && low > 0
  const shown = products.data?.filter((p) => (!filtersLow || isLow(p)) && nameKey(`${p.name} ${p.code} ${p.brand} ${p.category}`).includes(nameKey(search)))
  // A drawing repeated on every line says nothing: pictures show once there is one.
  const hasPictures = !!products.data?.some((p) => p.imageId !== null)
  const add = canManage && <Button onClick={() => setOpen({ kind: 'edit' })}><Plus />Ajouter un parfum</Button>
  const itemOf = (product: ProductSummary): StockItem | undefined => stock.data?.find((item) => item.productId === product.id)
  // Nothing to blend with, nothing to offer.
  const canPrepare = user.can('stock.create') && !!stock.data?.some((i) => i.isActive && ['concentrate', 'alcohol', 'ingredient'].includes(i.kind))
  // Only the perfume is known when coming from the home page: its stock may still be on its way.
  const asked = Number(params.get('stock'))
  const moving = open?.kind === 'stock' ? open.product : open === null && canMove ? products.data?.find((p) => p.id === asked) : undefined
  const movingItem = moving && itemOf(moving)
  return (
    <>
      <PageHeader
        title="Parfums et stock" description="Vos prix, et ce qu'il vous reste de chaque parfum."
        actions={
          <>
            {seesStock && <Button variant="ghost" asChild><Link to="/stock/mouvements">Historique</Link></Button>}
            {canManage && (
              <>
                <Button data-guide="sizes" variant="outline" onClick={() => setOpen({ kind: 'sizes' })}>Volumes des flacons</Button>
                <span data-guide="add-perfume">{add}</span>
              </>
            )}
          </>
        }
      />
      <Panel>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b px-5 py-3">
          <SearchInput value={search} onChange={setSearch} label="Rechercher un parfum" placeholder="Nom, code, marque ou catégorie" />
          {low > 0 && (
            <Button size="sm" variant={filtersLow ? 'default' : 'outline'} aria-pressed={filtersLow} onClick={() => setOnlyLow(!filtersLow)}>
              À réapprovisionner ({low})
            </Button>
          )}
        </div>
        {products.isPending && <ListSkeleton rows={8} />}
        {products.isError && <ErrorState error={products.error} onRetry={() => void products.refetch()} />}
        {products.data?.length === 0 && (
          <EmptyState title="Aucun parfum" description={canManage ? 'Un nom, un prix, la quantité que vous avez : votre premier parfum est prêt à vendre.' : 'Les parfums de la boutique apparaîtront ici.'} action={add} />
        )}
        {!!products.data?.length && shown?.length === 0 && <EmptyState title="Aucun parfum trouvé" description="Essayez une partie du nom, le code ou la marque." />}
        {shown && shown.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Parfum</TableHead>
                <TableHead>Prix</TableHead>
                <TableHead>En stock</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((product) => (
                <TableRow key={product.id}>
                  <TableCell className="py-2.5 pl-5">
                    <div className="flex items-center gap-3">
                      {hasPictures && <PerfumeImage imageId={product.imageId} className={cn(!product.isActive && 'opacity-50')} />}
                      <div>
                        <p className="text-base leading-snug font-medium">{product.name}</p>
                        <p className="text-xs text-muted-foreground">{[product.code, product.brand, product.category].filter(Boolean).join(', ')}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    {product.prices.length === 0
                      ? <span className="text-warning">Aucun prix</span>
                      : (
                        <ul className="flex flex-wrap max-w-104 gap-x-5 gap-y-1 max-lg:max-w-68">
                          {product.prices.map((p) => (
                            <li key={p.variantId} className="min-w-18">
                              <span className="block text-xs text-muted-foreground">{volume(p.volumeMilli)}</span>
                              <span className="block leading-snug">{money(p.priceMillimes)}</span>
                            </li>
                          ))}
                          {canManage && showsCosts && product.isActive && product.prices.some((p) => p.costMillimes === null) && (
                            <li className="self-end">
                              <button type="button" className="text-[0.8rem] text-muted-foreground underline underline-offset-4 hover:text-foreground" aria-label={`Indiquer le coût de ${product.name}`} onClick={() => setOpen({ kind: 'edit', product, costs: true })}>Indiquer le coût</button>
                            </li>
                          )}
                        </ul>
                      )}
                  </TableCell>
                  <TableCell>
                    <p className="text-base leading-snug font-medium">{volume(product.stockMilli)}</p>
                    {!product.isActive ? <StatusBadge tone="neutral">Retiré de la vente</StatusBadge> : product.status !== 'ok' && <StockBadge status={product.status} />}
                  </TableCell>
                  <TableCell className="pr-4">
                    <div data-guide="perfume-row" className="ml-auto flex w-fit items-center gap-1.5">
                      {canManage && !product.isActive
                        ? <Button variant="outline" size="sm" aria-label={`Remettre en vente ${product.name}`} disabled={setActive.isPending} onClick={() => setActive.mutate(product, done(`${product.name} est de nouveau en vente`))}>Remettre en vente</Button>
                        : canMove && <Button variant="outline" size="sm" aria-label={`Changer le stock de ${product.name}`} onClick={() => setOpen({ kind: 'stock', product })}>Changer le stock</Button>}
                      {canManage && <Button variant="outline" size="sm" aria-label={`Modifier ${product.name}`} onClick={() => setOpen({ kind: 'edit', product })}>Modifier</Button>}
                      {canManage && <DeleteButton name={product.name} disabled={remove.isPending} onClick={() => setOpen({ kind: 'delete', product })} />}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {open?.kind === 'edit' && <ProductSheet {...(open.product && { product: open.product })} startOnCosts={!!open.costs} all={products.data ?? []} onClose={close} />}
      {movingItem && (
        <StockDialog
          key={movingItem.id} item={movingItem} onClose={close}
          onPrepare={canPrepare ? () => setOpen({ kind: 'prepare', product: moving }) : undefined}
        />
      )}
      {open?.kind === 'prepare' && <PrepareSheet items={stock.data ?? []} productId={open.product.id} onClose={close} />}
      {open?.kind === 'sizes' && <SizesSheet products={products.data ?? []} onClose={close} />}
      {open?.kind === 'delete' && (
        <DeleteDialog
          name={open.product.name} onClose={close}
          instead={open.product.isActive ? {
            label: 'Ne plus le vendre, sans supprimer', onSelect: () => setActive.mutate(open.product, done(`${open.product.name} est retiré de la vente`))
          } : undefined}
          onDelete={() => remove.mutate(open.product, done(`${open.product.name} supprimé`))}
        >
          <p>Il disparaît de la caisse et de vos listes. Cette suppression est définitive.</p>
          {open.product.stockMilli > 0 && <p>Les {volume(open.product.stockMilli)} qui restent sortent du stock.</p>}
          <p>Vos ventes passées, vos reçus et vos chiffres ne changent pas.</p>
        </DeleteDialog>
      )}
    </>
  )
}

const productForm = productSchema.omit({ prices: true, costsFrom: true })
type ProductForm = z.input<typeof productForm>

function ProductSheet({ product, startOnCosts, all, onClose }: {
  product?: ProductSummary
  startOnCosts: boolean
  all: ProductSummary[]
  onClose: () => void
}) {
  const listId = useId()
  const sizes = useQuery(sizesQuery)
  const form = useForm<ProductForm, unknown, z.output<typeof productForm>>({
    resolver: zodResolver(productForm),
    defaultValues: {
      ...(product && { id: product.id }), name: product?.name ?? '', code: product?.code ?? '', brand: product?.brand ?? '',
      category: product?.category ?? '', description: product?.description ?? '', imageId: product?.imageId ?? null,
      loyaltyEligible: product?.loyaltyEligible ?? true, thresholdMilli: product?.thresholdMilli ?? null, initialStockMilli: null
    }
  })
  const [prices, setPrices] = useState<Record<number, number | null>>(
    () => Object.fromEntries(product?.prices.map((p) => [p.sizeId, p.priceMillimes]) ?? [])
  )
  const [costs, setCosts] = useState<Record<number, number | null>>(
    () => Object.fromEntries(product?.prices.map((p) => [p.sizeId, p.costMillimes]) ?? [])
  )
  const today = businessDate(new Date())
  const [costsFrom, setCostsFrom] = useState(today)
  const [priceErrors, setPriceErrors] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [imageId, setImageId] = useState(product?.imageId ?? null)
  const pick = useMutation({
    mutationFn: () => call(api.products.pickImage()),
    onSuccess: (image) => {
      if (!image) return
      setImageId(image.id)
      form.setValue('imageId', image.id)
    },
    onError: (failure) => setError(errorMessage(failure))
  })
  const save = useMutation({
    mutationFn: (values: z.output<typeof productForm>) =>
      call(
        api.products.save({
          ...values,
          prices: Object.entries(prices).flatMap(([sizeId, priceMillimes]) =>
            priceMillimes === null ? [] : [{ sizeId: Number(sizeId), priceMillimes, costMillimes: declaresCosts ? (costs[Number(sizeId)] ?? null) : null }]
          ),
          ...(changesCost && { costsFrom })
        })
      ),
    onSuccess: (saved) => {
      refreshShop()
      toast.success(product ? `${saved.name} enregistré` : `${saved.name} ajouté`)
      onClose()
    },
    onError: (failure) => setError(showFieldErrors(failure, form.setError, ['name', 'code', 'brand', 'category', 'description']))
  })
  const { errors } = form.formState
  const active = sizes.data?.filter((s) => s.isActive) ?? []
  const user = useUser()
  const declaresCosts = seesCosts(user) && user.can('finance.manage')
  const { money } = useFormat()
  const { data: shop } = useQuery(settingsQuery)
  const declared = new Map(product?.prices.map((p) => [p.sizeId, p.costMillimes]))
  // A first cost covers past sales too; only a change needs a date.
  const changesCost = declaresCosts && active.some(({ id }) => declared.get(id) != null && costs[id] != null && costs[id] !== declared.get(id))
  const wrong = (sizeId: number): string | undefined => {
    const [price, cost] = [prices[sizeId] ?? null, costs[sizeId] ?? null]
    if (Number.isNaN(price) || price === 0) return 'Prix invalide'
    if (!declaresCosts) return undefined
    if (Number.isNaN(cost)) return 'Coût invalide'
    if (price === null && cost !== null) return 'Indiquez aussi le prix'
    if (price !== null && cost === null && declared.get(sizeId) != null) return 'Indiquez le nouveau coût'
    return undefined
  }
  const wrongDate = priceErrors && changesCost && (!costsFrom || costsFrom > today)
  /** Shown beside the field to correct, once saving was tried. */
  const problemOf = (sizeId: number, field: 'price' | 'cost'): string | undefined => {
    const problem = priceErrors ? wrong(sizeId) : undefined
    return problem && /coût$|^Coût/.test(problem) === (field === 'cost') ? problem : undefined
  }
  const margin = (sizeId: number): number | null => {
    const [price, cost] = [prices[sizeId], costs[sizeId]]
    if (!price || cost == null || Number.isNaN(price) || Number.isNaN(cost)) return null
    return price - includedVat(price, shop?.vatPercent ?? null, shop?.currency ?? 'TND') - cost
  }
  return (
    <EditSheet
      title={product?.name ?? 'Nouveau parfum'} description={product ? `Code ${product.code}` : 'Un nom et un prix suffisent.'}
      error={error} pending={save.isPending} submitLabel={product ? 'Enregistrer' : 'Ajouter le parfum'} onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        const invalid = active.some((size) => !!wrong(size.id)) || (changesCost && (!costsFrom || costsFrom > today))
        setPriceErrors(invalid)
        if (!invalid) save.mutate(values)
      })}
    >
      <Field label="Nom du parfum" error={errors.name?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('name')} />}
      </Field>
      <fieldset className="grid gap-3">
        <legend className="sr-only">Prix de vente</legend>
        <div aria-hidden="true">
          <p className="font-medium">Prix de vente</p>
          <p className="text-[0.8rem] text-muted-foreground">Laissez vide un volume que vous ne vendez pas.</p>
        </div>
        <div className="grid grid-cols-3 items-start gap-x-3 gap-y-4">
          {active.map((size) => {
            const label = volume(size.volumeMilli)
            const problem = problemOf(size.id, 'price')
            return (
              <div key={size.id} className="grid gap-1.5">
                <span aria-hidden="true" className="text-muted-foreground">{label}</span>
                <AmountInput
                  kind="money" aria-label={`Prix ${label}`} aria-invalid={!!problem}
                  value={prices[size.id] ?? null} onChange={(value) => setPrices((p) => ({ ...p, [size.id]: value }))}
                />
                {problem && <p role="alert" className="text-[0.8rem] text-destructive">{problem}</p>}
              </div>
            )
          })}
        </div>
        <AddSize onError={setError} />
      </fieldset>
      {!product && user.can('stock.create') && (
        <AmountField
          control={form.control} name="initialStockMilli" kind="ml" label="Quantité en stock" optional
          hint="Ce que vous avez aujourd'hui, en millilitres."
        />
      )}
      {declaresCosts && (
        <MoreFields
          label="Ce que chaque flacon vous coûte" hint="Pour calculer votre bénéfice." startOpen={startOnCosts}
          hasError={active.some((size) => !!problemOf(size.id, 'cost')) || wrongDate}
        >
          <div className="grid grid-cols-[3.5rem_1fr_7rem] items-center gap-x-3 gap-y-2.5">
            {active.filter(({ id }) => prices[id] != null || costs[id] != null).map((size) => {
              const label = volume(size.volumeMilli)
              const problem = problemOf(size.id, 'cost')
              const left = margin(size.id)
              return (
                <div key={size.id} className="col-span-full grid grid-cols-subgrid items-center gap-y-1">
                  <span>{label}</span>
                  <AmountInput
                    kind="money" aria-label={`Coût ${label}`} aria-invalid={!!problem}
                    value={costs[size.id] ?? null} onChange={(value) => setCosts((c) => ({ ...c, [size.id]: value }))}
                  />
                  <span className={cn('text-right text-sm', left !== null && left < 0 ? 'text-destructive' : 'text-muted-foreground')}>
                    {left === null ? '' : <>reste <span className="font-medium">{money(left)}</span></>}
                  </span>
                  {problem && <p role="alert" className="col-span-full col-start-2 text-[0.8rem] text-destructive">{problem}</p>}
                </div>
              )
            })}
          </div>
          <p className="text-[0.8rem] text-muted-foreground">
            {active.some(({ id }) => prices[id] != null)
              ? `Parfum, flacon, emballage : ce que vous décidez d'y compter. « Reste » est ce que vous gagnez par flacon${shop?.vatPercent ? ', TVA et coût retirés' : ''}.`
              : "Indiquez d'abord un prix de vente."}
          </p>
          {changesCost && (
            <Field
              label="Nouveaux coûts à partir du" className="max-w-56" hint="Les ventes d'avant gardent l'ancien coût."
              error={wrongDate ? 'Date invalide' : undefined}
            >
              {(props) => <Input {...props} type="date" max={today} value={costsFrom} onChange={(event) => setCostsFrom(event.target.value)} />}
            </Field>
          )}
        </MoreFields>
      )}
      <MoreFields
        label="Photo, marque, catégorie et alerte" hint="Facultatif, à compléter quand vous voulez."
        hasError={!!(errors.brand ?? errors.category ?? errors.code ?? errors.description ?? errors.thresholdMilli)}
      >
        <div className="flex items-center gap-4">
          {imageId === null
            ? <PerfumeImage imageId={null} className="size-20" />
            : <img src={imageUrl(imageId)} alt="Photo du parfum" className="size-20 rounded-md object-cover" />}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={pick.isPending} onClick={() => pick.mutate()}>{imageId === null ? 'Choisir une photo' : 'Changer la photo'}</Button>
            {imageId !== null && (
              <Button
                type="button" variant="ghost" size="sm"
                onClick={() => {
                  setImageId(null)
                  form.setValue('imageId', null)
                }}
              >
                Retirer
              </Button>
            )}
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Marque" optional error={errors.brand?.message}>
            {(props) => <Input {...props} list={`${listId}-brands`} autoComplete="off" {...form.register('brand')} />}
          </Field>
          <Field label="Catégorie" optional error={errors.category?.message}>
            {(props) => <Input {...props} list={`${listId}-categories`} autoComplete="off" {...form.register('category')} />}
          </Field>
          <datalist id={`${listId}-brands`}>{[...new Set(all.map((p) => p.brand))].filter(Boolean).map((v) => <option key={v} value={v} />)}</datalist>
          <datalist id={`${listId}-categories`}>{[...new Set(all.map((p) => p.category))].filter(Boolean).map((v) => <option key={v} value={v} />)}</datalist>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <AmountField control={form.control} name="thresholdMilli" kind="ml" label="Alerte de stock bas" optional hint="Prévenir quand il reste cette quantité ou moins." />
          <Field label="Code" optional hint="Donné automatiquement si vide." error={errors.code?.message}>
            {(props) => <Input {...props} autoComplete="off" {...form.register('code')} />}
          </Field>
        </div>
        <Field label="Description" optional error={errors.description?.message}>
          {(props) => <Textarea {...props} rows={3} {...form.register('description')} />}
        </Field>
        {user.has('loyalty') && <ToggleField control={form.control} name="loyaltyEligible" label="Compte pour la fidélité" hint="Les achats de ce parfum avancent vers un parfum offert." />}
      </MoreFields>
    </EditSheet>
  )
}

/** A size that is missing, added without leaving the form. */
function AddSize({ onError }: { onError: (message: string | null) => void }) {
  const [volumeMilli, setVolume] = useState<number | null>(null)
  const [isOpen, setOpen] = useState(false)
  const save = useMutation({
    mutationFn: () => call(api.sizes.save({ volumeMilli: volumeMilli!, deductBottle: false, isActive: true })),
    onSuccess: () => {
      onError(null)
      setOpen(false)
      setVolume(null)
      refreshShop()
    },
    onError: (failure) => onError(errorMessage(failure))
  })
  if (!isOpen) return <Button type="button" variant="ghost" size="sm" className="-ml-2 justify-self-start" onClick={() => setOpen(true)}><Plus />Autre volume</Button>
  const add = (): void => {
    if (volumeMilli) save.mutate()
  }
  return (
    <div className="flex items-center gap-2">
      <div className="w-32">
        <AmountInput
          kind="ml" aria-label="Nouveau volume" autoFocus value={volumeMilli} onChange={setVolume}
          onKeyDown={(event) => {
            // Enter adds the size, it does not save the perfume.
            if (event.key !== 'Enter') return
            event.preventDefault()
            add()
          }}
        />
      </div>
      <Button type="button" variant="outline" disabled={!volumeMilli || save.isPending} onClick={add}>Ajouter ce volume</Button>
      <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
    </div>
  )
}

type SizeForm = z.input<typeof bottleSizeSchema>

function SizesSheet({ products, onClose }: { products: ProductSummary[]; onClose: () => void }) {
  const [removing, setRemoving] = useState<BottleSize | null>(null)
  const sizes = useQuery(sizesQuery)
  const [error, setError] = useState<string | null>(null)
  const settled = { onSuccess: () => { setError(null); refreshShop() }, onError: (failure: unknown) => setError(errorMessage(failure)) }
  const save = useMutation({ mutationFn: (size: SizeForm) => call(api.sizes.save(size)), ...settled })
  const remove = useMutation({ mutationFn: (size: BottleSize) => call(api.sizes.remove({ id: size.id })), ...settled })
  const priced = products.filter((p) => p.prices.some((price) => price.sizeId === removing?.id)).length
  const countsBottles = useUser().has('supplies')
  const form = useForm<SizeForm>({
    resolver: zodResolver(bottleSizeSchema), defaultValues: { volumeMilli: null as unknown as number, deductBottle: false, isActive: true }
  })
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:sm:max-w-lg">
        <SheetHeader className="border-b p-6">
          <SheetTitle className="text-xl font-semibold tracking-tight">Volumes des flacons</SheetTitle>
          <SheetDescription>Les tailles proposées à la vente. Les changements sont enregistrés aussitôt.</SheetDescription>
        </SheetHeader>
        <div className="relative grid flex-1 content-start gap-5 overflow-y-auto p-6">
          <FormError message={error} />
          {sizes.isPending && <ListSkeleton rows={3} />}
          <ul className="divide-y rounded-lg border">
            {sizes.data?.map((size) => {
              const label = volume(size.volumeMilli)
              const { id, volumeMilli, deductBottle, isActive } = size
              const update = (change: Partial<SizeForm>): void => save.mutate({ id, volumeMilli, deductBottle, isActive, ...change })
              return (
                <li key={id} className="grid gap-3 p-4">
                  <div className="flex items-center gap-3">
                    <p className="flex-1 text-base font-semibold">{label}</p>
                    <label className="flex items-center gap-2 text-muted-foreground">
                      <Switch checked={isActive} disabled={save.isPending} onCheckedChange={(value) => update({ isActive: value })} aria-label={`Proposer ${label} à la vente`} />
                      {isActive ? 'En vente' : 'Retiré'}
                    </label>
                    <DeleteButton name={label} disabled={remove.isPending} onClick={() => setRemoving(size)} />
                  </div>
                  {countsBottles && <label className="flex items-start gap-3">
                    <Switch className="mt-0.5" checked={deductBottle} disabled={save.isPending} onCheckedChange={(value) => update({ deductBottle: value })} aria-label={`Retirer un flacon vide de ${label} à chaque vente`} />
                    <span>
                      <span className="block">Retirer un flacon vide du stock à chaque vente</span>
                      <span className="block text-[0.8rem] text-muted-foreground">
                        {deductBottle ? `La vente est bloquée quand il n'y a plus de flacon ${label}.` : 'Les flacons vides ne sont pas comptés.'}
                      </span>
                    </span>
                  </label>}
                </li>
              )
            })}
          </ul>
          <form
            noValidate className="flex items-start gap-3"
            onSubmit={form.handleSubmit((size) => save.mutate(size, { onSuccess: () => form.reset() }))}
          >
            <AmountField control={form.control} name="volumeMilli" kind="ml" label="Nouveau volume" className="w-44" />
            <SubmitButton pending={save.isPending} variant="outline" className="mt-5.5">Ajouter</SubmitButton>
          </form>
        </div>
        {removing && (
          <DeleteDialog name={volume(removing.volumeMilli)} onClose={() => setRemoving(null)} onDelete={() => remove.mutate(removing)}>
            <p>{priced === 0 ? 'Aucun parfum ne le vend.' : `Son prix disparaît de ${plural(priced, 'parfum')}.`} Vos ventes passées ne changent pas.</p>
          </DeleteDialog>
        )}
      </SheetContent>
    </Sheet>
  )
}
