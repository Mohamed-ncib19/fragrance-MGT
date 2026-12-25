import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import type { z } from 'zod'
import { formatQuantity, type Unit } from '@shared/quantity'
import { prepareSchema, stockItemSchema, supplierSchema } from '@shared/schemas'
import type { StockItem, Supplier } from '@shared/types'
import { api, call, errorMessage, showFieldErrors } from '@/lib/api'
import { KIND_LABELS, UNIT_LABELS } from '@/lib/labels'
import { settingsQuery } from '@/lib/session'
import { newRef, refreshShop, suppliersQuery } from '@/lib/shop'
import { blank, useSave } from '@/lib/use-save'
import { AmountField } from '@/components/amount-field'
import { DeleteButton, DeleteDialog } from '@/components/delete-dialog'
import { EditSheet } from '@/components/edit-sheet'
import { ListSkeleton, SubmitButton } from '@/components/feedback'
import { Field, FormError } from '@/components/form'
import { MoreFields } from '@/components/more-fields'
import { SelectField } from '@/components/select-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'

const byName = (a: StockItem, b: StockItem): number => a.name.localeCompare(b.name, 'fr')
const optionOf = (item: StockItem) => ({ value: String(item.id), label: `${item.name}, ${formatQuantity(item.quantityMilli, item.unit)}` })

type PrepareForm = z.input<typeof prepareSchema>

export function PrepareSheet({ items, productId, onClose }: { items: StockItem[]; productId?: number; onClose: () => void }) {
  const form = useForm<PrepareForm>({
    resolver: zodResolver(prepareSchema),
    defaultValues: { clientRef: newRef(), productId: productId ?? blank, producedMilli: blank, note: '', lines: [{ itemId: blank, quantityMilli: blank }] }
  })
  const lines = useFieldArray({ control: form.control, name: 'lines' })
  const chosen = useWatch({ control: form.control, name: 'lines' })
  const { error, setError, mutation } = useSave((values: PrepareForm) => call(api.stock.prepare(values)), 'Préparation enregistrée', onClose)
  const perfumes = items.filter((i) => i.kind === 'perfume' && i.isActive).sort(byName)
  const ingredients = items.filter((i) => ['concentrate', 'alcohol', 'ingredient'].includes(i.kind) && i.isActive).sort(byName)
  const unitOf = (index: number): Unit => items.find((i) => i.id === chosen[index]?.itemId)?.unit ?? 'ml'
  const used = chosen.reduce((sum, l, i) => sum + (unitOf(i) === 'ml' && Number.isFinite(l.quantityMilli) ? (l.quantityMilli ?? 0) : 0), 0)
  const missing = perfumes.length === 0 ? "Créez d'abord un parfum." : ingredients.length === 0 ? "Ajoutez d'abord vos concentrés et votre alcool dans « Fournitures »." : null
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

type ItemForm = z.input<typeof stockItemSchema>
const LIQUIDS = ['concentrate', 'alcohol', 'ingredient']

/** Bottles and packaging are counted one by one; what goes in the blend, as measured. */
export function ItemSheet({ item, onClose }: { item?: StockItem; onClose: () => void }) {
  const { data: shop } = useQuery(settingsQuery)
  const form = useForm<ItemForm>({
    resolver: zodResolver(stockItemSchema),
    defaultValues: {
      ...(item && { id: item.id }), kind: (item?.kind ?? '') as ItemForm['kind'], name: item?.name ?? '', unit: item?.unit ?? 'ml',
      thresholdMilli: item?.thresholdMilli ?? null, initialStockMilli: null
    }
  })
  const [kind, chosenUnit] = useWatch({ control: form.control, name: ['kind', 'unit'] })
  const isMeasured = !kind || LIQUIDS.includes(kind)
  const unit: Unit = isMeasured ? chosenUnit : 'piece'
  const { errors } = form.formState
  const usual = !item && !isMeasured && shop ? shop.lowStockDefault : null
  const { error, setError, mutation } = useSave(
    (values: ItemForm) => call(api.stock.saveItem({
      ...values, unit, thresholdMilli: values.thresholdMilli ?? (usual === null ? null : usual * 1000)
    })),
    item ? 'Article enregistré' : ({ name }) => `${name} ajouté`, onClose
  )
  return (
    <EditSheet
      title={item?.name ?? 'Nouvel article'} description={item ? KIND_LABELS[item.kind] : 'Ce qui vous sert à préparer ou à emballer.'}
      error={error} pending={mutation.isPending} submitLabel={item ? 'Enregistrer' : "Ajouter l'article"} onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        mutation.mutate(values, { onError: (failure) => setError(showFieldErrors(failure, form.setError, ['name', 'unit', 'kind', 'thresholdMilli'])) })
      })}
    >
      <Field label="Nom" error={errors.name?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('name')} />}
      </Field>
      <SelectField
        control={form.control} name="kind" label="Type"
        options={(['concentrate', 'alcohol', 'ingredient', 'bottle', 'packaging'] as const).map((k) => ({ value: k, label: KIND_LABELS[k] }))}
      />
      {!item && <AmountField key={unit} control={form.control} name="initialStockMilli" kind={unit} label="Quantité en stock" optional hint="Ce que vous avez aujourd'hui." />}
      <MoreFields label={isMeasured ? 'Unité et alerte' : 'Alerte'} hint="Facultatif." hasError={!!(errors.unit ?? errors.thresholdMilli)}>
        {isMeasured && (
          <SelectField
            control={form.control} name="unit" label="Unité" {...(item && { hint: 'Ne peut plus changer après le premier mouvement.' })}
            options={(['ml', 'g', 'piece'] as const).map((u) => ({ value: u, label: UNIT_LABELS[u] }))}
          />
        )}
        <AmountField
          key={unit} control={form.control} name="thresholdMilli" kind={unit} label="Alerte de stock bas" optional
          hint={usual === null ? 'Prévenir quand il reste cette quantité ou moins.' : `Prévenir quand il en reste ${usual} ou moins, sauf autre choix ici.`}
        />
      </MoreFields>
    </EditSheet>
  )
}

type SupplierForm = z.input<typeof supplierSchema>

export function SuppliersSheet({ onClose }: { onClose: () => void }) {
  const suppliers = useQuery(suppliersQuery)
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null)
  const [removing, setRemoving] = useState<Supplier | null>(null)
  const remove = useMutation({ mutationFn: ({ id }: Supplier) => call(api.suppliers.remove({ id })), onSuccess: refreshShop })
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:sm:max-w-lg">
        <SheetHeader className="border-b p-6">
          <SheetTitle className="text-xl font-semibold tracking-tight">Fournisseurs</SheetTitle>
          <SheetDescription>À choisir quand vous ajoutez du stock.</SheetDescription>
        </SheetHeader>
        <div className="relative grid flex-1 content-start gap-5 overflow-y-auto p-6">
          <FormError message={remove.isError ? errorMessage(remove.error) : null} />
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
                  <DeleteButton name={supplier.name} disabled={remove.isPending} onClick={() => setRemoving(supplier)} />
                </li>
              ))}
            </ul>
          )}
          {editing
            ? <SupplierFields key={editing === 'new' ? 'new' : editing.id} {...(editing !== 'new' && { supplier: editing })} onDone={() => setEditing(null)} />
            : <Button variant="outline" className="justify-self-start" onClick={() => setEditing('new')}><Plus />Nouveau fournisseur</Button>}
        </div>
        {removing && (
          <DeleteDialog
            name={removing.name} onClose={() => setRemoving(null)}
            onDelete={() => {
              setEditing(null)
              remove.mutate(removing)
            }}
          >
            <p>Vos achats passés gardent son nom.</p>
          </DeleteDialog>
        )}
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
