import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { changePasswordSchema } from '@shared/schemas'
import { api, call, showFieldErrors } from '@/lib/api'
import { queryClient, sessionQuery, startSession, useUser } from '@/lib/session'
import { PageHeader, Panel, SubmitButton } from '@/components/feedback'
import { Field, FormError, PasswordInput } from '@/components/form'
import { EntryLayout, Wordmark } from '@/components/layout/entry-layout'
import { RecoveryCode } from '@/components/recovery-code'
import { Button } from '@/components/ui/button'

const passwordForm = changePasswordSchema
  .extend({ confirmation: z.string() })
  .refine((v) => v.newPassword === v.confirmation, { path: ['confirmation'], message: 'Les deux mots de passe sont différents' })
type PasswordForm = z.input<typeof passwordForm>

function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const form = useForm<PasswordForm>({
    resolver: zodResolver(passwordForm),
    defaultValues: { currentPassword: '', newPassword: '', confirmation: '' }
  })
  const [error, setError] = useState<string | null>(null)
  const change = useMutation({
    mutationFn: ({ currentPassword, newPassword }: PasswordForm) => call(api.auth.changePassword({ currentPassword, newPassword })),
    onSuccess: (user) => {
      form.reset()
      queryClient.setQueryData(sessionQuery.queryKey, user)
      toast.success('Mot de passe changé')
      onDone?.()
    },
    onError: (failure) => setError(showFieldErrors(failure, form.setError, ['currentPassword', 'newPassword']))
  })
  const { errors } = form.formState
  return (
    <form
      noValidate className="grid max-w-sm gap-5"
      onSubmit={form.handleSubmit((values) => {
        setError(null)
        change.mutate(values)
      })}
    >
      <Field label="Mot de passe actuel" error={errors.currentPassword?.message}>
        {(props) => <PasswordInput {...props} autoComplete="off" {...form.register('currentPassword')} />}
      </Field>
      <Field label="Nouveau mot de passe" hint="Au moins 8 caractères." error={errors.newPassword?.message}>
        {(props) => <PasswordInput {...props} autoComplete="new-password" {...form.register('newPassword')} />}
      </Field>
      <Field label="Confirmer le nouveau mot de passe" error={errors.confirmation?.message}>
        {(props) => <PasswordInput {...props} autoComplete="new-password" {...form.register('confirmation')} />}
      </Field>
      <FormError message={error} />
      <SubmitButton className="justify-self-start" pending={change.isPending}>Changer mon mot de passe</SubmitButton>
    </form>
  )
}

/** The only screen available while the password was chosen by someone else. */
export function FirstPasswordPage() {
  const user = useUser()
  return (
    <EntryLayout side={<Wordmark />}>
      <h1 className="text-3xl font-semibold tracking-tight">Choisissez votre mot de passe</h1>
      <p className="mt-2 mb-7 max-w-[60ch] text-muted-foreground">
        Bonjour {user.fullName}. Votre mot de passe actuel est provisoire. Choisissez-en un nouveau, connu de personne d'autre.
      </p>
      <ChangePasswordForm />
      <Button
        variant="link" className="mt-4 justify-self-start self-start px-0 text-gold-deep"
        onClick={() => void api.auth.logout().finally(() => startSession(null))}
      >
        Se déconnecter
      </Button>
    </EntryLayout>
  )
}

export function AccountPage() {
  const user = useUser()
  return (
    <>
      <PageHeader title="Mon compte" description={`${user.fullName}, identifiant « ${user.username} ».`} />
      <Panel className="grid gap-5 p-6">
        <h2 className="text-lg font-semibold">Mot de passe</h2>
        <ChangePasswordForm />
      </Panel>
      {user.isOwner && <RenewRecoveryCode />}
    </>
  )
}

const renewForm = z.object({ password: z.string().min(1, 'Saisissez votre mot de passe') })

function RenewRecoveryCode() {
  const form = useForm<z.input<typeof renewForm>>({ resolver: zodResolver(renewForm), defaultValues: { password: '' } })
  const [error, setError] = useState<string | null>(null)
  const renew = useMutation({
    mutationFn: ({ password }: z.input<typeof renewForm>) => call(api.auth.renewRecoveryCode({ password })),
    onSuccess: () => form.reset(),
    onError: (failure) => setError(showFieldErrors(failure, form.setError, ['password']))
  })
  return (
    <Panel className="grid gap-5 p-6">
      <div>
        <h2 className="text-lg font-semibold">Code de secours</h2>
        <p className="mt-1 max-w-[70ch] text-sm text-muted-foreground">
          Il vous rend l'accès si vous oubliez votre mot de passe. Si vous l'avez perdu, créez-en un nouveau : l'ancien
          cessera de fonctionner.
        </p>
      </div>
      {renew.data ? (
        <RecoveryCode code={renew.data.recoveryCode} doneLabel="Terminé" onDone={() => renew.reset()} />
      ) : (
        <form
          noValidate className="grid max-w-sm gap-5"
          onSubmit={form.handleSubmit((values) => {
            setError(null)
            renew.mutate(values)
          })}
        >
          <Field label="Votre mot de passe" error={form.formState.errors.password?.message}>
            {(props) => <PasswordInput {...props} autoComplete="off" {...form.register('password')} />}
          </Field>
          <FormError message={error} />
          <SubmitButton variant="outline" className="justify-self-start" pending={renew.isPending}>Créer un nouveau code</SubmitButton>
        </form>
      )}
    </Panel>
  )
}
