import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { loginSchema, recoverOwnerSchema } from '@shared/schemas'
import type { AppState } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { startSession } from '@/lib/session'
import { SubmitButton } from '@/components/feedback'
import { Field, FormError, PasswordInput } from '@/components/form'
import { EntryLayout } from '@/components/layout/entry-layout'
import { RecoveryCode } from '@/components/recovery-code'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function LoginPage({ state }: { state: AppState }) {
  const [view, setView] = useState<'login' | 'forgotten'>('login')
  return (
    <EntryLayout
      side={
        <>
          <div className="my-auto grid justify-items-center gap-6 text-center">
            {state.boutique?.logo && (
              <img src={state.boutique.logo} alt="" className="size-28 rounded-xl bg-card object-contain p-2" />
            )}
            <p className="font-display text-4xl leading-tight text-sidebar-accent-foreground">{state.boutique?.name}</p>
          </div>
          <p className="text-xs opacity-65">Misk Fragrance, version {state.version}</p>
        </>
      }
    >
      <div className="w-full max-w-sm">
        {view === 'login' ? (
          <LoginForm onForgotten={() => setView('forgotten')} />
        ) : (
          <ForgottenForm onBack={() => setView('login')} />
        )}
      </div>
    </EntryLayout>
  )
}

function LoginForm({ onForgotten }: { onForgotten: () => void }) {
  const form = useForm<z.input<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' }
  })
  const login = useMutation({
    mutationFn: (values: z.input<typeof loginSchema>) => call(api.auth.login(values)),
    onSuccess: startSession,
    onError: () => {
      form.resetField('password')
      form.setFocus('password')
    }
  })
  const { errors } = form.formState
  return (
    <form noValidate className="grid gap-5" onSubmit={form.handleSubmit((values) => login.mutate(values))}>
      <h1 className="font-display text-4xl">Connexion</h1>
      <Field label="Nom d'utilisateur" error={errors.username?.message}>
        {(props) => <Input {...props} autoFocus autoComplete="off" {...form.register('username')} />}
      </Field>
      <Field label="Mot de passe" error={errors.password?.message}>
        {(props) => <PasswordInput {...props} autoComplete="off" {...form.register('password')} />}
      </Field>
      <FormError message={login.error && errorMessage(login.error)} />
      <SubmitButton size="lg" pending={login.isPending}>Se connecter</SubmitButton>
      <Button type="button" variant="link" className="justify-self-start px-0 text-gold-deep" onClick={onForgotten}>
        Mot de passe oublié ?
      </Button>
    </form>
  )
}

function ForgottenForm({ onBack }: { onBack: () => void }) {
  const form = useForm<z.input<typeof recoverOwnerSchema>>({
    resolver: zodResolver(recoverOwnerSchema),
    defaultValues: { username: '', recoveryCode: '', newPassword: '' }
  })
  const recover = useMutation({
    mutationFn: (values: z.input<typeof recoverOwnerSchema>) => call(api.auth.recoverOwner(values))
  })
  const { errors } = form.formState

  if (recover.data) {
    return (
      <div className="grid gap-5">
        <h1 className="font-display text-4xl">Accès rétabli</h1>
        <p className="text-muted-foreground">L'ancien code ne fonctionne plus. En voici un nouveau.</p>
        <RecoveryCode code={recover.data.recoveryCode} doneLabel="Aller à la connexion" onDone={onBack} />
      </div>
    )
  }
  return (
    <form noValidate className="grid gap-5" onSubmit={form.handleSubmit((values) => recover.mutate(values))}>
      <div>
        <h1 className="font-display text-4xl">Mot de passe oublié</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Employé : demandez à un administrateur de réinitialiser votre mot de passe. Propriétaire : utilisez le code
          de secours noté lors de la configuration.
        </p>
      </div>
      <Field label="Nom d'utilisateur du propriétaire" error={errors.username?.message}>
        {(props) => <Input {...props} autoFocus autoComplete="off" {...form.register('username')} />}
      </Field>
      <Field label="Code de secours" error={errors.recoveryCode?.message}>
        {(props) => <Input {...props} autoComplete="off" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" {...form.register('recoveryCode')} />}
      </Field>
      <Field label="Nouveau mot de passe" hint="Au moins 8 caractères." error={errors.newPassword?.message}>
        {(props) => <PasswordInput {...props} autoComplete="new-password" {...form.register('newPassword')} />}
      </Field>
      <FormError message={recover.error && errorMessage(recover.error)} />
      <div className="flex gap-3">
        <SubmitButton size="lg" pending={recover.isPending}>Changer le mot de passe</SubmitButton>
        <Button type="button" size="lg" variant="ghost" onClick={onBack}>Retour</Button>
      </div>
    </form>
  )
}
