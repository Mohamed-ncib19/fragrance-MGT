import { useId, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { MoreHorizontal, PackagePlus, Plus, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import type { z } from 'zod'
import { businessDate } from '@shared/dates'
import { includedVat } from '@shared/pricing'
import { bottleSizeSchema, productSchema } from '@shared/schemas'
import { nameKey } from '@shared/text'
import type { BottleSize, ProductSummary } from '@shared/types'
import { api, call, errorMessage, showFieldErrors } from '@/lib/api'
import { imageUrl, useFormat, volume } from '@/lib/format'
import { settingsQuery, useUser } from '@/lib/session'
import { productsQuery, refreshShop, sizesQuery, stockQuery } from '@/lib/shop'
import { AmountField, AmountInput } from '@/components/amount-field'
import { EditSheet } from '@/components/edit-sheet'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge, SubmitButton } from '@/components/feedback'
import { Field, FormError } from '@/components/form'
import { MoreFields } from '@/components/more-fields'
import { PerfumeImage, SearchInput, StockBadge } from '@/components/shop'
import { ToggleField } from '@/components/toggle-field'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { ReceiveSheet } from './stock-forms'

export function ProductsPage() {
  const user = useUser()
  const canManage = user.can('products.manage')
  const seesCosts = user.can('finance.view')
  const { money } = useFormat()
  const products = useQuery(productsQuery)
  const [search, setSearch] = useState('')
  // The home page and the point of sale open the form directly.
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<ProductSummary | 'new' | null>(canManage && params.has('nouveau') ? 'new' : null)
  const canReceive = user.can('stock.view') && user.can('stock.create')
  const stock = useQuery({ ...stockQuery, enabled: canReceive })
  const [receiving, setReceiving] = useState<number | null>(null)
  const [sizes, setSizes] = useState(false)
  const setActive = useMutation({
    mutationFn: (product: ProductSummary) => call(api.products.setActive({ id: product.id, isActive: !product.isActive })),
    onSuccess: (saved) => {
      refreshShop()
      toast.success(saved.isActive ? `${saved.name} est de nouveau en vente` : `${saved.name} est retiré de la vente`)
    },
    onError: (error) => toast.error(errorMessage(error))
  })
  const shown = products.data?.filter((p) => nameKey(`${p.name} ${p.code} ${p.brand} ${p.category}`).includes(nameKey(search)))
  const add = canManage && <Button onClick={() => setEditing('new')}><Plus />Ajouter un parfum</Button>
  const itemOf = (product: ProductSummary) => stock.data?.find((item) => item.productId === product.id)
  return (
    <>
      <PageHeader
        title="Parfums" description="Ce que vous vendez : le prix de chaque volume et la quantité qui reste."
        actions={canManage && (
          <>
            <Button data-guide="sizes" variant="outline" onClick={() => setSizes(true)}>Volumes des flacons</Button>
            <span data-guide="add-perfume">{add}</span>
          </>
        )}
      />
      <Panel>
        <div className="border-b p-4">
          <SearchInput value={search} onChange={setSearch} label="Rechercher un parfum" placeholder="Nom, code, marque ou catégorie" />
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
                <TableHead>Prix par volume</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((product) => (
                <TableRow key={product.id}>
                  <TableCell className="py-2.5 pl-5">
                    <div className="flex items-center gap-3">
                      <PerfumeImage imageId={product.imageId} />
                      <div><p className="font-medium">{product.name}</p><p className="text-muted-foreground">{[product.code, product.brand, product.category].filter(Boolean).join(', ')}</p></div>
                    </div>
                  </TableCell>
                  <TableCell>
                    {product.prices.length === 0 ? <span className="text-warning">Aucun prix</span> : (
                      <ul>{product.prices.map((p) => <li key={p.variantId}><span className="text-muted-foreground">{volume(p.volumeMilli)}</span> {money(p.priceMillimes)}{seesCosts && p.costMillimes === null && <span className="text-muted-foreground"> sans coût</span>}</li>)}</ul>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="inline-block min-w-20">{volume(product.stockMilli)}</span>
                    {product.isActive ? <StockBadge status={product.status} /> : <StatusBadge tone="neutral">Retiré de la vente</StatusBadge>}
                  </TableCell>
                  <TableCell className="pr-4">
                    <div data-guide="perfume-row" className="ml-auto flex w-fit items-center gap-1.5">
                      {canReceive && product.isActive && itemOf(product) && (
                        <Button variant="outline" size="sm" aria-label={`Ajouter du stock, ${product.name}`} onClick={() => setReceiving(itemOf(product)!.id)}><PackagePlus />Ajouter du stock</Button>
                      )}
                      {canManage && <Button variant="outline" size="sm" aria-label={`Modifier ${product.name}`} onClick={() => setEditing(product)}>Modifier</Button>}
                      {canManage && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={`Actions pour ${product.name}`}><MoreHorizontal /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem onSelect={() => setActive.mutate(product)}>{product.isActive ? 'Retirer de la vente' : 'Remettre en vente'}</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {editing && <ProductSheet {...(editing !== 'new' && { product: editing })} all={products.data ?? []} onClose={() => {
        setEditing(null)
        if (params.size > 0) setParams({}, { replace: true })
      }} />}
      {receiving !== null && <ReceiveSheet items={stock.data ?? []} itemId={receiving} onClose={() => setReceiving(null)} />}
      {sizes && <SizesSheet onClose={() => setSizes(false)} />}
    </>
  )
}

const productForm = productSchema.omit({ prices: true, costsFrom: true })
type ProductForm = z.input<typeof productForm>

function ProductSheet({ product, all, onClose }: { product?: ProductSummary; all: ProductSummary[]; onClose: () => void }) {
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
  const { can } = useUser()
  const declaresCosts = can('finance.view') && can('finance.manage')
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
  const margin = (sizeId: number): number | null => {
    const [price, cost] = [prices[sizeId], costs[sizeId]]
    if (!price || cost == null || Number.isNaN(price) || Number.isNaN(cost)) return null
    return price - includedVat(price, shop?.vatPercent ?? null, shop?.currency ?? 'TND') - cost
  }
  return (
    <EditSheet
      title={product?.name ?? 'Nouveau parfum'} description={product ? `Code ${product.code}` : 'Un nom et un prix suffisent. Le reste peut attendre.'}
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
      <fieldset className="grid gap-3 border-t pt-5">
        <legend className="sr-only">Prix par volume</legend>
        <div aria-hidden="true">
          <p className="font-medium">Prix par volume</p>
          <p className="text-[0.8rem] text-muted-foreground">Laissez vide un volume qui n'est pas vendu.</p>
        </div>
        {active.length === 0 && sizes.data && <p className="text-muted-foreground">Créez d'abord un volume avec « Volumes des flacons ».</p>}
        <div className={cn('grid items-center gap-x-3 gap-y-2.5', declaresCosts ? 'grid-cols-[3.5rem_1fr_1fr_6.5rem]' : 'grid-cols-[3.5rem_12rem]')}>
          {active.length > 0 && (
            <div aria-hidden="true" className="col-span-full grid grid-cols-subgrid text-[0.8rem] text-muted-foreground">
              <span /><span>Prix de vente</span>{declaresCosts && <><span>Coût</span><span className="text-right">Marge</span></>}
            </div>
          )}
          {active.map((size) => {
            const label = volume(size.volumeMilli)
            const problem = priceErrors ? wrong(size.id) : undefined
            const left = margin(size.id)
            return (
              <div key={size.id} className="col-span-full grid grid-cols-subgrid items-center gap-y-1">
                <span className="font-medium">{label}</span>
                <AmountInput
                  kind="money" aria-label={`Prix ${label}`} aria-invalid={problem === 'Prix invalide' || problem === 'Indiquez aussi le prix'}
                  value={prices[size.id] ?? null} onChange={(value) => setPrices((p) => ({ ...p, [size.id]: value }))}
                />
                {declaresCosts && (
                  <>
                    <AmountInput
                      kind="money" aria-label={`Coût ${label}`} aria-invalid={problem === 'Coût invalide' || problem === 'Indiquez le nouveau coût'}
                      value={costs[size.id] ?? null} onChange={(value) => setCosts((c) => ({ ...c, [size.id]: value }))}
                    />
                    <span className={cn('text-right text-sm', left !== null && left < 0 ? 'text-destructive' : 'text-muted-foreground')}>{left === null ? '—' : money(left)}</span>
                  </>
                )}
                {problem && <p role="alert" className="col-span-full col-start-2 text-[0.8rem] text-destructive">{problem}</p>}
              </div>
            )
          })}
        </div>
        {declaresCosts && (
          <p className="text-[0.8rem] text-muted-foreground">
            Le coût est ce que ce flacon vous revient : parfum, flacon, emballage, ou ce que vous décidez d'y compter. La marge est ce qui reste du prix{shop?.vatPercent ? ', TVA et coût retirés' : ''}.
          </p>
        )}
        {changesCost && (
          <Field
            label="Nouveaux coûts à partir du" className="max-w-56" hint="Les ventes d'avant gardent l'ancien coût."
            error={priceErrors && (!costsFrom || costsFrom > today) ? 'Date invalide' : undefined}
          >
            {(props) => <Input {...props} type="date" max={today} value={costsFrom} onChange={(event) => setCostsFrom(event.target.value)} />}
          </Field>
        )}
      </fieldset>
      {!product && can('stock.create') && (
        <div className="border-t pt-5">
          <AmountField
            control={form.control} name="initialStockMilli" kind="ml" label="Quantité en stock" optional className="max-w-64"
            hint="Ce que vous avez aujourd'hui. Vide si le parfum arrive plus tard."
          />
        </div>
      )}
      <MoreFields
        label="Photo, marque, catégorie et alerte" hint="Facultatif, à compléter quand vous voulez." startOpen={!!product}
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
        <ToggleField control={form.control} name="loyaltyEligible" label="Compte pour la fidélité" hint="Les achats de ce parfum avancent vers un parfum offert." />
      </MoreFields>
    </EditSheet>
  )
}

type SizeForm = z.input<typeof bottleSizeSchema>

function SizesSheet({ onClose }: { onClose: () => void }) {
  const sizes = useQuery(sizesQuery)
  const [error, setError] = useState<string | null>(null)
  const settled = { onSuccess: () => { setError(null); refreshShop() }, onError: (failure: unknown) => setError(errorMessage(failure)) }
  const save = useMutation({ mutationFn: (size: SizeForm) => call(api.sizes.save(size)), ...settled })
  const remove = useMutation({ mutationFn: (size: BottleSize) => call(api.sizes.remove({ id: size.id })), ...settled })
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
        <div className="grid flex-1 content-start gap-5 overflow-y-auto p-6">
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
                    {!size.isUsed && (
                      <Button variant="ghost" size="icon-sm" className="text-destructive" disabled={remove.isPending} aria-label={`Supprimer ${label}`} onClick={() => remove.mutate(size)}><Trash2 /></Button>
                    )}
                  </div>
                  <label className="flex items-start gap-3">
                    <Switch className="mt-0.5" checked={deductBottle} disabled={save.isPending} onCheckedChange={(value) => update({ deductBottle: value })} aria-label={`Retirer un flacon vide de ${label} à chaque vente`} />
                    <span>
                      <span className="block">Retirer un flacon vide du stock à chaque vente</span>
                      <span className="block text-[0.8rem] text-muted-foreground">
                        {deductBottle ? `La vente est bloquée quand il n'y a plus de flacon ${label}.` : 'Les flacons vides ne sont pas comptés.'}
                      </span>
                    </span>
                  </label>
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
      </SheetContent>
    </Sheet>
  )
}
