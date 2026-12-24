import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { settingsSchema } from '@shared/schemas'
import type { SettingsView } from '@shared/types'
import { api, call, showFieldErrors } from '@/lib/api'
import { appStateQuery, queryClient, settingsQuery } from '@/lib/session'
import { ErrorState, ListSkeleton, PageHeader, Panel, SubmitButton } from '@/components/feedback'
import { FormError } from '@/components/form'
import { BoutiqueFields, PreferenceFields, type SettingsForm } from '@/components/settings-fields'
import { Button } from '@/components/ui/button'

export function SettingsPage() {
  const settings = useQuery(settingsQuery)
  return (
    <>
      <PageHeader title="Paramètres" description="Identité de la boutique, reçus et réglages généraux." />
      {settings.isPending && <Panel><ListSkeleton rows={8} /></Panel>}
      {settings.isError && <Panel><ErrorState error={settings.error} onRetry={() => void settings.refetch()} /></Panel>}
      {settings.data && <Form settings={settings.data} />}
    </>
  )
}

function Form({ settings: { logo, ...values } }: { settings: SettingsView }) {
  const form = useForm<SettingsForm>({ resolver: zodResolver(settingsSchema), defaultValues: values })
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (input: SettingsForm) => call(api.settings.update(input)),
    onSuccess: ({ logo: _logo, ...saved }) => {
      form.reset(saved)
      for (const { queryKey } of [settingsQuery, appStateQuery]) void queryClient.invalidateQueries({ queryKey })
      toast.success('Paramètres enregistrés')
    },
    onError: (failure) => setError(showFieldErrors(failure, form.setError, Object.keys(values) as (keyof SettingsForm)[]))
  })
  const { errors, isDirty } = form.formState
  const fields = { register: form.register, control: form.control, errors }
  return (
    <form
      noValidate className="grid gap-6"
      onSubmit={form.handleSubmit((input) => {
        setError(null)
        save.mutate(input)
      })}
    >
      <Panel className="grid gap-5 p-6">
        <h2 className="text-lg font-semibold">Boutique</h2>
        <BoutiqueFields {...fields} setValue={form.setValue} initialLogo={logo} pickLogo={api.settings.pickLogo} />
      </Panel>
      <Panel className="grid gap-5 p-6">
        <h2 className="text-lg font-semibold">Reçus et préférences</h2>
        <PreferenceFields {...fields} />
      </Panel>
      <FormError message={error} />
      <div className="flex gap-2">
        <SubmitButton pending={save.isPending} disabled={!isDirty}>Enregistrer les paramètres</SubmitButton>
        {isDirty && <Button type="button" variant="ghost" onClick={() => form.reset()}>Annuler les modifications</Button>}
      </div>
    </form>
  )
}
