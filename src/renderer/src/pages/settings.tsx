import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import { settingsSchema } from '@shared/schemas'
import type { SettingsView } from '@shared/types'
import { api, call, showFieldErrors } from '@/lib/api'
import { appStateQuery, queryClient, settingsQuery } from '@/lib/session'
import { ErrorState, ListSkeleton, PageHeader, Panel, SubmitButton } from '@/components/feedback'
import { FormError } from '@/components/form'
import { BoutiqueFields, PreferenceFields, SalesRuleFields, TaxFields, type AllSettingsForm, type SettingsForm } from '@/components/settings-fields'
import { Button } from '@/components/ui/button'

export function SettingsPage() {
  const settings = useQuery(settingsQuery)
  return (
    <>
      <PageHeader title="Réglages de la boutique" description="Ce qui figure sur vos reçus, la TVA, et les limites de remise et de remboursement." />
      {settings.isPending && <Panel><ListSkeleton rows={8} /></Panel>}
      {settings.isError && <Panel><ErrorState error={settings.error} onRetry={() => void settings.refetch()} /></Panel>}
      {settings.data && <Form settings={settings.data} />}
    </>
  )
}

function Form({ settings: { logo, ...values } }: { settings: SettingsView }) {
  const form = useForm<AllSettingsForm>({ resolver: zodResolver(settingsSchema), defaultValues: values })
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (input: AllSettingsForm) => call(api.settings.update(input)),
    onSuccess: ({ logo: _logo, ...saved }) => {
      form.reset(saved)
      for (const { queryKey } of [settingsQuery, appStateQuery]) void queryClient.invalidateQueries({ queryKey })
      toast.success('Paramètres enregistrés')
    },
    onError: (failure) => setError(showFieldErrors(failure, form.setError, Object.keys(values) as (keyof AllSettingsForm)[]))
  })
  const { errors, isDirty } = form.formState
  // The first two groups are shared with the setup wizard, whose form is smaller.
  const shared = form as unknown as UseFormReturn<SettingsForm>
  const fields = { register: shared.register, control: shared.control, errors }
  return (
    <form
      noValidate className="grid gap-5"
      onSubmit={form.handleSubmit((input) => {
        setError(null)
        save.mutate(input)
      })}
    >
      <Panel className="grid gap-5 p-6">
        <h2 className="text-lg font-semibold">Coordonnées</h2>
        <BoutiqueFields {...fields} setValue={shared.setValue} initialLogo={logo} pickLogo={api.settings.pickLogo} />
      </Panel>
      <Panel className="grid gap-5 p-6">
        <h2 className="text-lg font-semibold">Reçus et préférences</h2>
        <PreferenceFields {...fields} />
      </Panel>
      <Panel className="grid gap-5 p-6">
        <h2 className="text-lg font-semibold">TVA</h2>
        <TaxFields register={form.register} control={form.control} errors={errors} />
      </Panel>
      <Panel className="grid gap-5 p-6">
        <h2 className="text-lg font-semibold">Remises et remboursements</h2>
        <SalesRuleFields register={form.register} control={form.control} errors={errors} />
      </Panel>
      <FormError message={error} />
      {/* Always at hand on this long page, on the right where the notifications never are. */}
      <div className="sticky bottom-0 -mx-8 flex justify-end gap-2 border-t bg-background px-8 py-3 max-lg:-mx-5 max-lg:px-5">
        {isDirty && <Button type="button" variant="ghost" onClick={() => form.reset()}>Annuler les modifications</Button>}
        <SubmitButton pending={save.isPending} disabled={!isDirty}>Enregistrer les paramètres</SubmitButton>
      </div>
    </form>
  )
}
