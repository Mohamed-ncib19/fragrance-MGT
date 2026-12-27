import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'
import { customerSchema } from '@shared/schemas'
import type { CustomerSummary } from '@shared/types'
import { api, call, showFieldErrors } from '@/lib/api'
import { refreshShop } from '@/lib/shop'
import { EditSheet } from '@/components/edit-sheet'
import { Field } from '@/components/form'
import { ToggleField } from '@/components/toggle-field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type CustomerForm = z.input<typeof customerSchema>

export function CustomerSheet({ customer, name = '', onSaved, onClose }: {
  customer?: CustomerSummary
  /** What was typed in the search, to avoid typing it again. */
  name?: string
  onSaved?: (customer: CustomerSummary) => void
  onClose: () => void
}) {
  const looksLikePhone = /^[+\d\s().-]+$/.test(name)
  const form = useForm<CustomerForm>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      ...(customer && { id: customer.id }), fullName: customer?.fullName ?? (looksLikePhone ? '' : name),
      phone: customer?.phone ?? (looksLikePhone ? name : ''), email: customer?.email ?? '', notes: customer?.notes ?? '',
      isVip: customer?.isVip ?? false
    }
  })
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (values: CustomerForm) => call(api.customers.save(values)),
    onSuccess: (saved) => {
      refreshShop()
      // At the till the name appears in the cart: no notification over the perfumes.
      if (!onSaved) toast.success(customer ? `${saved.fullName} enregistré` : `${saved.fullName} ajouté aux clients`)
      onSaved?.(saved)
      onClose()
    },
    onError: (failure) => setError(showFieldErrors(failure, form.setError, ['fullName', 'phone', 'email', 'notes']))
  })
  const { errors } = form.formState
  return (
    <EditSheet
      title={customer?.fullName ?? 'Nouveau client'} description="Le numéro de téléphone permet de retrouver le client à la caisse."
      error={error} pending={save.isPending} submitLabel={customer ? 'Enregistrer' : 'Ajouter le client'} onClose={onClose}
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        save.mutate(values)
      })}
    >
      <Field label="Nom complet" error={errors.fullName?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('fullName')} />}
      </Field>
      <Field label="Téléphone" optional error={errors.phone?.message}>
        {(props) => <Input {...props} type="tel" autoComplete="off" {...form.register('phone')} />}
      </Field>
      <Field label="E-mail" optional error={errors.email?.message}>
        {(props) => <Input {...props} type="email" autoComplete="off" {...form.register('email')} />}
      </Field>
      <Field label="Notes" optional hint="Goûts, allergies, préférences." error={errors.notes?.message}>
        {(props) => <Textarea {...props} rows={4} {...form.register('notes')} />}
      </Field>
      <ToggleField control={form.control} name="isVip" label="Client VIP" hint="Affiche « VIP » à côté de son nom. Ne change ni ses prix ni sa fidélité." />
    </EditSheet>
  )
}
