import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'
import { businessDate } from '@shared/dates'
import { formatQuantity, type Unit } from '@shared/quantity'
import { adjustSchema, prepareSchema, receiveSchema, stockItemSchema, supplierSchema, withdrawSchema } from '@shared/schemas'
import type { StockItem, StockKind, Supplier } from '@shared/types'
import { api, call, showFieldErrors } from '@/lib/api'
import { KIND_LABELS, UNIT_LABELS } from '@/lib/labels'
import { settingsQuery } from '@/lib/session'
import { newRef, refreshShop, suppliersQuery } from '@/lib/shop'
import { AmountField } from '@/components/amount-field'
import { EditSheet } from '@/components/edit-sheet'
import { ListSkeleton, SubmitButton } from '@/components/feedback'
import { Field, FormError } from '@/components/form'
import { SelectField } from '@/components/select-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'

/** Empty numbers start as null: the schema then says what is missing. */
const blank = null as unknown as number
const byName = (a: StockItem, b: StockItem): number => a.name.localeCompare(b.name, 'fr')
const optionOf = (item: StockItem) => ({ value: String(item.id), label: `${item.name}, ${formatQuantity(item.quantityMilli, item.unit)}` })

function useSave<Values>(save: (values: Values) => Promise<unknown>, message: string, onClose: () => void) {
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: () => {
      refreshShop()
      toast.success(message)
      onClose()
    }
  })
  return { error, setError, mutation }
}

type ReceiveForm = z.input<typeof receiveSchema>

export function ReceiveSheet({ items, itemId, onClose }: { items: StockItem[]; itemId?: number; onClose: () => void }) {
  const suppliers = useQuery(suppliersQuery)
  const form = useForm<ReceiveForm>({
    resolver: zodResolver(receiveSchema),
    defaultValues: {
      clientRef: newRef(), type: 'purchase', supplierId: null, reference: '', date: businessDate(new Date()),
      lines: [{ itemId: itemId ?? blank, quantityMilli: blank, costMillimes: null }]
    }
  })
  const lines = useFieldArray({ control: form.control, name: 'lines' })
  const [type, chosen] = useWatch({ control: form.control, name: ['type', 'lines'] })
  const { error, setError, mutation } = useSave((values: ReceiveForm) => call(api.stock.receive(values)), 'Entrée de stock enregistrée', onClose)
  const options = items.filter((i) => i.isActive).sort(byName).map(optionOf)
  const unitOf = (index: number): Unit => items.find((i) => i.id === chosen[index]?.itemId)?.unit ?? 'ml'
  const { errors } = form.formState
  return (
    <EditSheet
      wide title="Entrée de stock" description="Ce qui entre dans la boutique : livraison d'un fournisseur ou stock de départ."
      error={error} pending={mutation.isPending} submitLabel="Enregistrer l'entrée" onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['date', 'supplierId', 'reference'])) })
      })}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          control={form.control} name="type" label="Type d'entrée"
          options={[{ value: 'purchase', label: 'Achat' }, { value: 'initial', label: 'Stock de départ' }]}
        />
        <Field label="Date" error={errors.date?.message}>
          {(props) => <Input {...props} type="date" max={businessDate(new Date())} {...form.register('date')} />}
        </Field>
        {type === 'purchase' && (
          <>
            {!!suppliers.data?.length && (
              <SelectField
                control={form.control} name="supplierId" label="Fournisseur (facultatif)" numeric none="Non précisé"
                options={suppliers.data.map((s) => ({ value: String(s.id), label: s.name }))}
              />
            )}
            <Field label="Numéro de facture" optional error={errors.reference?.message}>
              {(props) => <Input {...props} autoComplete="off" {...form.register('reference')} />}
            </Field>
          </>
        )}
      </div>
      <div className="grid gap-4 border-t pt-5">
        {lines.fields.map((line, index) => (
          <div key={line.id} role="group" aria-label={`Article ${index + 1}`} className="grid grid-cols-[minmax(0,1fr)_8rem_9rem_2.25rem] items-start gap-3">
            <SelectField control={form.control} name={`lines.${index}.itemId`} label="Article" numeric options={options} />
            <AmountField control={form.control} name={`lines.${index}.quantityMilli`} kind={unitOf(index)} label="Quantité" key={`${line.id}-${unitOf(index)}`} />
            <AmountField control={form.control} name={`lines.${index}.costMillimes`} kind="money" label="Coût total" hint="Facultatif" />
            <Button
              type="button" variant="ghost" size="icon" className="mt-5.5 text-destructive" aria-label={`Retirer l'article ${index + 1}`}
              disabled={lines.fields.length === 1} onClick={() => lines.remove(index)}
            ><Trash2 /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => lines.append({ itemId: blank, quantityMilli: blank, costMillimes: null })}>
          <Plus />Ajouter un article
        </Button>
      </div>
    </EditSheet>
  )
}

type PrepareForm = z.input<typeof prepareSchema>

export function PrepareSheet({ items, onClose }: { items: StockItem[]; onClose: () => void }) {
  const form = useForm<PrepareForm>({
    resolver: zodResolver(prepareSchema),
    defaultValues: { clientRef: newRef(), productId: blank, producedMilli: blank, note: '', lines: [{ itemId: blank, quantityMilli: blank }] }
  })
  const lines = useFieldArray({ control: form.control, name: 'lines' })
  const chosen = useWatch({ control: form.control, name: 'lines' })
  const { error, setError, mutation } = useSave((values: PrepareForm) => call(api.stock.prepare(values)), 'Préparation enregistrée', onClose)
  const perfumes = items.filter((i) => i.kind === 'perfume' && i.isActive).sort(byName)
  const ingredients = items.filter((i) => ['concentrate', 'alcohol', 'ingredient'].includes(i.kind) && i.isActive).sort(byName)
  const unitOf = (index: number): Unit => items.find((i) => i.id === chosen[index]?.itemId)?.unit ?? 'ml'
  const used = chosen.reduce((sum, l, i) => sum + (unitOf(i) === 'ml' && Number.isFinite(l.quantityMilli) ? (l.quantityMilli ?? 0) : 0), 0)
  const missing = perfumes.length === 0 ? "Créez d'abord un parfum." : ingredients.length === 0 ? "Ajoutez d'abord vos concentrés et votre alcool dans l'onglet Ingrédients." : null
  return (
    <EditSheet
      wide title="Préparer un parfum" description="Notez les quantités réellement utilisées. Elles sortent du stock, et le parfum obtenu y entre."
      error={error ?? missing} pending={mutation.isPending} submitLabel="Enregistrer la préparation" onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['productId', 'producedMilli', 'note'])) })
      })}
    >
      <SelectField
        control={form.control} name="productId" label="Parfum préparé" numeric
        options={perfumes.map((p) => ({ ...optionOf(p), value: String(p.productId) }))}
      />
      <div className="grid gap-4 border-t pt-5">
        {lines.fields.map((line, index) => (
          <div key={line.id} role="group" aria-label={`Ingrédient ${index + 1}`} className="grid grid-cols-[minmax(0,1fr)_10rem_2.25rem] items-start gap-3">
            <SelectField control={form.control} name={`lines.${index}.itemId`} label="Ingrédient" numeric options={ingredients.map(optionOf)} />
            <AmountField control={form.control} name={`lines.${index}.quantityMilli`} kind={unitOf(index)} label="Quantité utilisée" key={`${line.id}-${unitOf(index)}`} />
            <Button
              type="button" variant="ghost" size="icon" className="mt-5.5 text-destructive" aria-label={`Retirer l'ingrédient ${index + 1}`}
              disabled={lines.fields.length === 1} onClick={() => lines.remove(index)}
            ><Trash2 /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => lines.append({ itemId: blank, quantityMilli: blank })}>
          <Plus />Ajouter un ingrédient
        </Button>
      </div>
      <div className="grid gap-5 border-t pt-5 sm:grid-cols-2">
        <AmountField
          control={form.control} name="producedMilli" kind="ml" label="Parfum obtenu"
          hint={used > 0 ? `${formatQuantity(used, 'ml')} de liquide utilisés. Mesurez ce qui est réellement obtenu.` : 'Mesurez ce qui est réellement obtenu.'}
        />
        <Field label="Note" optional error={form.formState.errors.note?.message}>
          {(props) => <Input {...props} autoComplete="off" {...form.register('note')} />}
        </Field>
      </div>
    </EditSheet>
  )
}

type AdjustForm = z.input<typeof adjustSchema>

export function AdjustSheet({ item, onClose }: { item: StockItem; onClose: () => void }) {
  const form = useForm<AdjustForm>({
    resolver: zodResolver(adjustSchema), defaultValues: { itemId: item.id, countedMilli: blank, expectedMilli: item.quantityMilli, reason: '' }
  })
  const counted = useWatch({ control: form.control, name: 'countedMilli' })
  const gap = Number.isFinite(counted) && counted !== null ? counted - item.quantityMilli : null
  const { error, setError, mutation } = useSave((values: AdjustForm) => call(api.stock.adjust(values)), `Stock de ${item.name} corrigé`, onClose)
  return (
    <EditSheet
      title="Corriger après comptage" description={`${item.name} : ${formatQuantity(item.quantityMilli, item.unit)} selon l'application.`}
      error={error} pending={mutation.isPending} submitLabel="Enregistrer la correction" onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['countedMilli', 'reason'])) })
      })}
    >
      <AmountField
        control={form.control} name="countedMilli" kind={item.unit} label="Quantité comptée" autoFocus
        hint={gap === null ? 'Ce que vous avez réellement devant vous.' : gap === 0 ? 'Aucun écart.' : `Écart de ${gap > 0 ? '+' : ''}${formatQuantity(gap, item.unit)}, enregistré à votre nom.`}
      />
      <Field label="Raison" error={form.formState.errors.reason?.message}>
        {(props) => <Input {...props} autoComplete="off" placeholder="Inventaire, évaporation…" {...form.register('reason')} />}
      </Field>
    </EditSheet>
  )
}

type WithdrawForm = z.input<typeof withdrawSchema>

export function WithdrawSheet({ item, onClose }: { item: StockItem; onClose: () => void }) {
  const form = useForm<WithdrawForm>({
    resolver: zodResolver(withdrawSchema), defaultValues: { clientRef: newRef(), itemId: item.id, quantityMilli: blank, type: 'loss', reason: '' }
  })
  const { error, setError, mutation } = useSave((values: WithdrawForm) => call(api.stock.withdraw(values)), 'Sortie de stock enregistrée', onClose)
  return (
    <EditSheet
      title="Perte ou utilisation" description={`${item.name} : ${formatQuantity(item.quantityMilli, item.unit)} en stock.`}
      error={error} pending={mutation.isPending} submitLabel="Enregistrer la sortie" onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['quantityMilli', 'reason'])) })
      })}
    >
      <SelectField
        control={form.control} name="type" label="Type de sortie"
        options={[{ value: 'loss', label: 'Perte (casse, fuite, périmé)' }, { value: 'use', label: 'Utilisation (testeur, emballage, échantillon)' }]}
      />
      <AmountField control={form.control} name="quantityMilli" kind={item.unit} label="Quantité sortie" />
      <Field label="Raison" error={form.formState.errors.reason?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('reason')} />}
      </Field>
    </EditSheet>
  )
}

type ItemForm = z.input<typeof stockItemSchema>

export function ItemSheet({ kind, item, onClose }: { kind: StockKind; item?: StockItem; onClose: () => void }) {
  const isIngredient = ['concentrate', 'alcohol', 'ingredient'].includes(kind)
  const { data: shop } = useQuery(settingsQuery)
  const form = useForm<ItemForm>({
    resolver: zodResolver(stockItemSchema),
    defaultValues: {
      ...(item && { id: item.id }), kind: kind as ItemForm['kind'], name: item?.name ?? '', unit: item?.unit ?? (isIngredient ? 'ml' : 'piece'),
      // The general setting counts units: it only suits what is counted in units.
      thresholdMilli: item ? item.thresholdMilli : isIngredient || !shop ? null : shop.lowStockDefault * 1000
    }
  })
  const unit = useWatch({ control: form.control, name: 'unit' })
  const { error, setError, mutation } = useSave((values: ItemForm) => call(api.stock.saveItem(values)), item ? 'Article enregistré' : 'Article ajouté', onClose)
  return (
    <EditSheet
      title={item?.name ?? 'Nouvel article'} description={item ? KIND_LABELS[item.kind] : "La quantité s'enregistre ensuite, par une entrée de stock."}
      error={error} pending={mutation.isPending} submitLabel={item ? 'Enregistrer' : "Ajouter l'article"} onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['name', 'unit', 'kind', 'thresholdMilli'])) })
      })}
    >
      <Field label="Nom" error={form.formState.errors.name?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('name')} />}
      </Field>
      {isIngredient && (
        <>
          <SelectField
            control={form.control} name="kind" label="Type"
            options={(['concentrate', 'alcohol', 'ingredient'] as const).map((k) => ({ value: k, label: KIND_LABELS[k] }))}
          />
          <SelectField
            control={form.control} name="unit" label="Unité" {...(item && { hint: "Ne peut plus changer après le premier mouvement." })}
            options={(['ml', 'g', 'piece'] as const).map((u) => ({ value: u, label: UNIT_LABELS[u] }))}
          />
        </>
      )}
      <AmountField key={unit} control={form.control} name="thresholdMilli" kind={unit} label="Alerte de stock bas" optional hint="Prévenir quand il reste cette quantité ou moins." />
    </EditSheet>
  )
}

type SupplierForm = z.input<typeof supplierSchema>

export function SuppliersSheet({ onClose }: { onClose: () => void }) {
  const suppliers = useQuery(suppliersQuery)
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null)
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:sm:max-w-lg">
        <SheetHeader className="border-b p-6">
          <SheetTitle className="text-xl font-semibold tracking-tight">Fournisseurs</SheetTitle>
          <SheetDescription>À choisir lors d'une entrée de stock.</SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-5 overflow-y-auto p-6">
          {suppliers.isPending && <ListSkeleton rows={3} />}
          {suppliers.data?.length === 0 && editing === null && <p className="text-muted-foreground">Aucun fournisseur enregistré.</p>}
          {!!suppliers.data?.length && (
            <ul className="divide-y rounded-lg border">
              {suppliers.data.map((supplier) => (
                <li key={supplier.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{supplier.name}</p>
                    <p className="truncate text-muted-foreground">{supplier.phone || 'Sans téléphone'}</p>
                  </div>
                  <Button variant="outline" size="sm" aria-label={`Modifier ${supplier.name}`} onClick={() => setEditing(supplier)}>Modifier</Button>
                </li>
              ))}
            </ul>
          )}
          {editing
            ? <SupplierFields key={editing === 'new' ? 'new' : editing.id} {...(editing !== 'new' && { supplier: editing })} onDone={() => setEditing(null)} />
            : <Button variant="outline" className="justify-self-start" onClick={() => setEditing('new')}><Plus />Nouveau fournisseur</Button>}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function SupplierFields({ supplier, onDone }: { supplier?: Supplier; onDone: () => void }) {
  const form = useForm<SupplierForm>({
    resolver: zodResolver(supplierSchema),
    defaultValues: { ...(supplier && { id: supplier.id }), name: supplier?.name ?? '', phone: supplier?.phone ?? '', notes: supplier?.notes ?? '' }
  })
  const { error, setError, mutation } = useSave((values: SupplierForm) => call(api.suppliers.save(values)), 'Fournisseur enregistré', onDone)
  const { errors } = form.formState
  return (
    <form
      noValidate className="grid gap-4 rounded-lg border p-4"
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['name', 'phone', 'notes'])) })
      })}
    >
      <Field label="Nom du fournisseur" error={errors.name?.message}>
        {(props) => <Input {...props} autoFocus autoComplete="off" {...form.register('name')} />}
      </Field>
      <Field label="Téléphone" optional error={errors.phone?.message}>
        {(props) => <Input {...props} type="tel" autoComplete="off" {...form.register('phone')} />}
      </Field>
      <Field label="Notes" optional error={errors.notes?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('notes')} />}
      </Field>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>Annuler</Button>
        <SubmitButton pending={mutation.isPending}>Enregistrer</SubmitButton>
      </div>
    </form>
  )
}
