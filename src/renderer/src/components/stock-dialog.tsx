import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { Minus, Plus, Scale, type LucideIcon } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { businessDate } from '@shared/dates'
import type { PermissionKey } from '@shared/permissions'
import { formatQuantity, type Unit } from '@shared/quantity'
import type { StockItem } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { useUser } from '@/lib/session'
import { newRef, suppliersQuery } from '@/lib/shop'
import { useSave } from '@/lib/use-save'
import { AmountField } from '@/components/amount-field'
import { SubmitButton } from '@/components/feedback'
import { Field, FormError } from '@/components/form'
import { MoreFields } from '@/components/more-fields'
import { SelectField } from '@/components/select-field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

type Change = 'add' | 'remove' | 'count'

const CHANGES: { change: Change; label: string; text: string; field: string; icon: LucideIcon; permission: PermissionKey }[] = [
  { change: 'add', label: 'Ajouter', text: "J'en ai reçu", field: 'Combien en ajouter ?', icon: Plus, permission: 'stock.create' },
  { change: 'remove', label: 'Retirer', text: 'Casse, testeur', field: 'Combien en retirer ?', icon: Minus, permission: 'stock.adjust' },
  { change: 'count', label: 'Corriger', text: "J'ai compté", field: 'Combien en avez-vous vraiment ?', icon: Scale, permission: 'stock.adjust' }
]
const QUICK: Record<Unit, number[]> = { ml: [50, 100, 250, 500, 1000], g: [50, 100, 250, 500, 1000], piece: [10, 20, 50, 100] }
const WHY = [{ value: 'loss', label: 'Cassé, perdu ou périmé' }, { value: 'use', label: 'Testeur ou échantillon' }] as const

interface StockForm {
  quantityMilli: number | null
  why: 'loss' | 'use'
  note: string
  costMillimes: number | null
  origin: 'purchase' | 'initial'
  supplierId: number | null
  reference: string
  date: string
}

const choice = 'cursor-pointer rounded-lg border outline-none hover:border-gold/60 has-checked:border-gold has-checked:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring'

/** Everything that changes a quantity: one number to type, and what it gives. */
export function StockDialog({ item, onPrepare, onClose }: {
  item: StockItem
  /** Offered for a perfume the shop can blend itself. */
  onPrepare?: (() => void) | undefined
  onClose: () => void
}) {
  const { can } = useUser()
  const navigate = useNavigate()
  const suppliers = useQuery(suppliersQuery)
  const changes = CHANGES.filter(({ permission }) => can(permission))
  const [change, setChange] = useState<Change>(changes[0]?.change ?? 'add')
  const [clientRef] = useState(newRef)
  const today = businessDate(new Date())
  const form = useForm<StockForm>({
    defaultValues: { quantityMilli: null, why: 'loss', note: '', costMillimes: null, origin: 'purchase', supplierId: null, reference: '', date: today }
  })
  const [typed, origin] = useWatch({ control: form.control, name: ['quantityMilli', 'origin'] })
  const quantity = typed !== null && Number.isFinite(typed) ? typed : null
  const after = quantity === null ? null : change === 'add' ? item.quantityMilli + quantity : change === 'remove' ? item.quantityMilli - quantity : quantity
  const text = (value: number): string => formatQuantity(value, item.unit)

  const { error, setError, mutation } = useSave(async (values: StockForm & { quantityMilli: number }) => {
    const { quantityMilli, note } = values
    if (change === 'count') {
      await call(api.stock.adjust({ itemId: item.id, countedMilli: quantityMilli, expectedMilli: item.quantityMilli, reason: note.trim() || 'Comptage' }))
    } else if (change === 'remove') {
      const why = WHY.find(({ value }) => value === values.why)!
      await call(api.stock.withdraw({ clientRef, itemId: item.id, quantityMilli, type: why.value, reason: note.trim() || why.label }))
    } else {
      await call(api.stock.receive({
        clientRef, type: values.origin, supplierId: values.origin === 'purchase' ? values.supplierId : null, reference: values.reference, date: values.date,
        lines: [{ itemId: item.id, quantityMilli, costMillimes: values.costMillimes }]
      }))
    }
  }, () => `${item.name} : ${text(after ?? 0)} en stock`, onClose)

  const submit = form.handleSubmit((values) => {
    setError(null)
    const refuse = (message: string): void => form.setError('quantityMilli', { message })
    if (quantity === null || (change !== 'count' && quantity === 0)) return refuse('Indiquez une quantité')
    if (item.unit === 'piece' && quantity % 1000 !== 0) return refuse('Un nombre entier')
    if (after !== null && after < 0) return refuse(`Il n'y en a que ${text(item.quantityMilli)}`)
    if (change === 'count' && quantity === item.quantityMilli) return refuse("C'est déjà la quantité enregistrée")
    if (Number.isNaN(values.costMillimes)) return form.setError('costMillimes', { message: 'Montant invalide' })
    if (!values.date || values.date > today) return form.setError('date', { message: 'Date invalide' })
    mutation.mutate({ ...values, quantityMilli: quantity }, { onError: (failure) => setError(errorMessage(failure)) })
  })
  const { errors } = form.formState
  const current = CHANGES.find((c) => c.change === change)!
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100vh-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-md">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="pr-8 text-xl font-semibold tracking-tight">{item.name}</DialogTitle>
          <DialogDescription>{text(item.quantityMilli)} en stock aujourd'hui</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit}>
          <div className="grid gap-5 px-6 py-5">
            {changes.length > 1 && (
              <div role="radiogroup" aria-label="Que voulez-vous faire ?" className="grid auto-cols-fr grid-flow-col gap-2">
                {changes.map(({ change: value, label, text: hint, icon: Icon }) => (
                  <label key={value} className={cn(choice, 'grid justify-items-center gap-0.5 px-2 py-3 text-center')}>
                    <input
                      type="radio" name="change" className="sr-only" checked={change === value}
                      onChange={() => {
                        setChange(value)
                        setError(null)
                        form.clearErrors()
                        form.setFocus('quantityMilli')
                      }}
                    />
                    <Icon className="mb-1 size-5 text-gold" />
                    <span className="font-semibold">{label}</span>
                    <span className="text-[0.8rem] text-muted-foreground">{hint}</span>
                  </label>
                ))}
              </div>
            )}
            <div className="grid gap-2">
              <AmountField control={form.control} name="quantityMilli" kind={item.unit} label={current.field} autoFocus />
              {change === 'add' && (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quantités courantes">
                  {QUICK[item.unit].map((n) => (
                    <Button
                      key={n} type="button" variant="outline" size="sm"
                      onClick={() => {
                        form.clearErrors('quantityMilli')
                        form.setValue('quantityMilli', n * 1000)
                      }}
                    >{text(n * 1000)}</Button>
                  ))}
                </div>
              )}
            </div>
            {change === 'remove' && (
              <div role="radiogroup" aria-label="Pourquoi ?" className="grid grid-cols-2 gap-2">
                {WHY.map(({ value, label }) => (
                  <label key={value} className={cn(choice, 'px-3 py-2 text-center')}>
                    <input type="radio" value={value} className="sr-only" {...form.register('why')} />
                    {label}
                  </label>
                ))}
              </div>
            )}
            {change !== 'add' && (
              <Field label="Note" optional>
                {(props) => <Input {...props} autoComplete="off" maxLength={200} {...form.register('note')} />}
              </Field>
            )}
            {change === 'add' && (
              <MoreFields label="Prix payé, fournisseur et date" hint="Facultatif" hasError={!!(errors.costMillimes ?? errors.date)}>
                <div className="grid grid-cols-2 gap-4">
                  <SelectField
                    control={form.control} name="origin" label="D'où vient-il ?"
                    options={[{ value: 'purchase', label: 'Un achat' }, { value: 'initial', label: "Je l'avais déjà" }]}
                  />
                  <Field label="Date" error={errors.date?.message}>
                    {(props) => <Input {...props} type="date" max={today} {...form.register('date')} />}
                  </Field>
                  {origin === 'purchase' && (
                    <>
                      <AmountField control={form.control} name="costMillimes" kind="money" label="Prix payé" optional />
                      <Field label="Facture" optional>
                        {(props) => <Input {...props} autoComplete="off" maxLength={60} {...form.register('reference')} />}
                      </Field>
                      {!!suppliers.data?.length && (
                        <SelectField
                          control={form.control} name="supplierId" label="Fournisseur" numeric none="Non précisé"
                          options={suppliers.data.map((s) => ({ value: String(s.id), label: s.name }))}
                        />
                      )}
                    </>
                  )}
                </div>
              </MoreFields>
            )}
            {change === 'add' && onPrepare && (
              <p className="text-muted-foreground">
                Mélangé en boutique ?{' '}
                <button type="button" className="text-foreground underline underline-offset-4" onClick={onPrepare}>Retirer aussi les ingrédients utilisés</button>
              </p>
            )}
          </div>
          <div className="grid gap-3 border-t bg-muted/40 px-6 py-4">
            <p className="flex items-baseline justify-between" aria-live="polite">
              <span className="text-muted-foreground">Il y en aura</span>
              <strong data-testid="stock-after" className={cn('text-xl font-semibold', after !== null && after < 0 && 'text-destructive')}>{after === null ? '—' : text(after)}</strong>
            </p>
            <FormError message={error} />
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="sm" className="mr-auto -ml-2 text-muted-foreground" onClick={() => void navigate(`/stock/mouvements?article=${item.id}`)}>Historique</Button>
              <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
              <SubmitButton pending={mutation.isPending}>Enregistrer</SubmitButton>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
