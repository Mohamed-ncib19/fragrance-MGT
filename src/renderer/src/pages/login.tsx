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
import { Logo } from '@/components/brand/logo'
import { LoginLayout } from '@/components/layout/entry-layout'
import { RecoveryCode } from '@/components/recovery-code'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function LoginPage({ state }: { state: AppState }) {
  const [view, setView] = useState<'login' | 'forgotten'>('login')
  return (
    <LoginLayout>
      {state.boutique?.logo
        ? <img src={state.boutique.logo} alt={state.boutique.name} className="mx-auto max-h-32 max-w-full object-contain" />
        : <Logo className="scale-110" />}
      {view === 'login' ? (
        <LoginForm boutique={state.boutique?.name ?? ''} onForgotten={() => setView('forgotten')} />
      ) : (
        <ForgottenForm onBack={() => setView('login')} />
      )}
      <p className="text-center text-xs text-muted-foreground">Version {state.version}</p>
    </LoginLayout>
  )
}

function LoginForm({ boutique, onForgotten }: { boutique: string; onForgotten: () => void }) {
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
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Connexion</h1>
        <p className="mt-1 text-sm text-muted-foreground">{boutique}</p>
      </div>
      <Field label="Nom d'utilisateur" error={errors.username?.message}>
        {(props) => <Input {...props} autoFocus autoComplete="off" {...form.register('username')} />}
      </Field>
      <Field label="Mot de passe" error={errors.password?.message}>
        {(props) => <PasswordInput {...props} autoComplete="off" {...form.register('password')} />}
      </Field>
      <FormError message={login.error && errorMessage(login.error)} />
      <SubmitButton size="lg" pending={login.isPending}>Se connecter</SubmitButton>
      <Button type="button" variant="link" className="justify-self-center px-0 text-gold-deep" onClick={onForgotten}>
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
        <h1 className="text-3xl font-semibold tracking-tight">Accès rétabli</h1>
        <p className="text-muted-foreground">L'ancien code ne fonctionne plus. En voici un nouveau.</p>
        <RecoveryCode code={recover.data.recoveryCode} doneLabel="Aller à la connexion" onDone={onBack} />
      </div>
    )
  }
  return (
    <form noValidate className="grid gap-5" onSubmit={form.handleSubmit((values) => recover.mutate(values))}>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Mot de passe oublié</h1>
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
