import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { cn } from 'cn'
import { Check } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { adminSchema, boutiqueSchema, newPassword, preferencesSchema, type SetupDraft } from '@shared/schemas'
import type { AppState } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { appStateQuery, queryClient } from '@/lib/session'
import { Flacon } from '@/components/brand/flacon'
import { SubmitButton } from '@/components/feedback'
import { Field, FormError, PasswordInput } from '@/components/form'
import { EntryLayout, Wordmark } from '@/components/layout/entry-layout'
import { PickBackup } from '@/components/pick-backup'
import { RecoveryCode } from '@/components/recovery-code'
import { BoutiqueFields, PreferenceFields, emptySettings, type SettingsForm } from '@/components/settings-fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const STEPS = ['Boutique', 'Compte propriétaire', 'Préférences']

const ownerSchema = adminSchema
  .extend({ password: newPassword, confirmation: z.string() })
  .refine((v) => v.password === v.confirmation, {
    path: ['confirmation'],
    message: 'Les deux mots de passe sont différents'
  })
type OwnerForm = z.input<typeof ownerSchema>
const wizardSchema = boutiqueSchema.extend(preferencesSchema.shape)

const keysOf = <T extends object>(schema: { shape: T }) => Object.keys(schema.shape) as (keyof T & string)[]
const pick = <T extends object, K extends keyof T>(source: T, keys: readonly K[]): Pick<T, K> =>
  Object.fromEntries(keys.map((key) => [key, source[key]])) as Pick<T, K>

export function SetupPage({ draft }: { draft: AppState['draft'] }) {
  // The password is never saved, so a resumed setup returns to that step at most.
  const [step, setStep] = useState(Math.min(draft?.step ?? 0, 1))
  const settings = useForm<SettingsForm>({
    resolver: zodResolver(wizardSchema),
    defaultValues: { ...emptySettings, ...draft?.boutique, ...draft?.preferences }
  })
  const owner = useForm<OwnerForm>({
    resolver: zodResolver(ownerSchema),
    defaultValues: { fullName: '', username: '', password: '', confirmation: '', ...draft?.admin }
  })

  const saveDraft = (next: number): void => {
    const values = settings.getValues()
    const { fullName, username } = owner.getValues()
    const preferences = pick(values, keysOf(preferencesSchema))
    const content: SetupDraft = {
      step: next,
      boutique: pick(values, keysOf(boutiqueSchema)),
      admin: { fullName, username },
      preferences: Number.isInteger(preferences.lowStockDefault) ? preferences : { ...preferences, lowStockDefault: 0 }
    }
    // Convenience only: losing the draft must not stop the setup.
    void api.setup.saveDraft(content)
  }

  const go = (next: number): void => {
    saveDraft(next)
    setStep(next)
  }

  const complete = useMutation({
    mutationFn: async () => {
      const values = settings.getValues()
      const { fullName, username, password } = owner.getValues()
      return call(
        api.setup.complete({
          boutique: pick(values, keysOf(boutiqueSchema)),
          admin: { fullName, username, password },
          preferences: pick(values, keysOf(preferencesSchema))
        })
      )
    }
  })

  const done = complete.data
  const progress = done ? 1 : step / STEPS.length

  const next = async (): Promise<void> => {
    if (step === 0 && (await settings.trigger(keysOf(boutiqueSchema), { shouldFocus: true }))) go(1)
    if (step === 1 && (await owner.trigger(undefined, { shouldFocus: true }))) go(2)
    if (step === 2 && (await settings.trigger(undefined, { shouldFocus: true }))) complete.mutate()
  }

  return (
    <EntryLayout
      side={
        <>
          <Wordmark />
          <Flacon
            level={progress} className="my-auto h-56 self-center"
            label={done ? 'Configuration terminée' : `Étape ${step + 1} sur ${STEPS.length}`}
          />
          <ol className="grid gap-3 text-sm">
            {STEPS.map((label, index) => {
              const isDone = !!done || index < step
              const isCurrent = !done && index === step
              return (
                <li key={label} aria-current={isCurrent ? 'step' : undefined} className="flex items-center gap-3">
                  <span
                    className={cn(
                      'grid size-6 place-items-center rounded-full border border-sidebar-border text-xs',
                      isCurrent && 'border-gold text-gold',
                      isDone && 'border-gold bg-gold text-sidebar'
                    )}
                  >
                    {isDone ? <Check className="size-3.5" /> : index + 1}
                  </span>
                  <span className={cn(isCurrent && 'font-medium text-sidebar-accent-foreground')}>{label}</span>
                </li>
              )
            })}
          </ol>
        </>
      }
    >
      {done ? (
        <div className="grid gap-6">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Votre boutique est prête</h1>
            <p className="mt-2 text-muted-foreground">Une dernière chose avant de vous connecter.</p>
          </div>
          <RecoveryCode
            code={done.recoveryCode} doneLabel="Aller à la connexion"
            onDone={() => void queryClient.invalidateQueries({ queryKey: appStateQuery.queryKey })}
          />
        </div>
      ) : (
        <form
          noValidate
          className="grid gap-7"
          onSubmit={(event) => {
            event.preventDefault()
            void next()
          }}
        >
          {step === 0 && (
            <>
              <StepTitle title="Votre boutique" text="Ces informations apparaîtront sur vos reçus. Vous pourrez les modifier plus tard." />
              <BoutiqueFields
                register={settings.register} control={settings.control} errors={settings.formState.errors}
                setValue={settings.setValue} initialLogo={draft?.logo ?? null} pickLogo={api.setup.pickLogo}
              />
            </>
          )}
          {step === 1 && (
            <>
              <StepTitle title="Votre compte" text="Le propriétaire a tous les droits et crée les comptes des employés." />
              <OwnerFields form={owner} />
            </>
          )}
          {step === 2 && (
            <>
              <StepTitle title="Vos préférences" text="Les réglages proposés conviennent à la plupart des boutiques." />
              <PreferenceFields register={settings.register} control={settings.control} errors={settings.formState.errors} />
            </>
          )}
          <FormError message={complete.error && errorMessage(complete.error)} />
          <div className="flex items-center gap-3">
            <SubmitButton size="lg" pending={complete.isPending}>
              {step === 2 ? 'Terminer la configuration' : 'Continuer'}
            </SubmitButton>
            {step > 0 && (
              <Button type="button" size="lg" variant="ghost" disabled={complete.isPending} onClick={() => go(step - 1)}>
                Retour
              </Button>
            )}
          </div>
        </form>
      )}
      {/* Outside the wizard's form: confirming a restoration must not submit it. */}
      {!done && step === 0 && (
        <section className="mt-10 grid gap-3 border-t pt-6">
          <div>
            <h2 className="font-medium">Vous avez déjà une sauvegarde ?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Retrouvez votre boutique sur ce nouvel ordinateur, sans rien ressaisir.</p>
          </div>
          <PickBackup pick={api.setup.pickBackup} restore={api.setup.restore} />
        </section>
      )}
    </EntryLayout>
  )
}

function StepTitle({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 max-w-[60ch] text-muted-foreground">{text}</p>
    </div>
  )
}

function OwnerFields({ form }: { form: ReturnType<typeof useForm<OwnerForm>> }) {
  const { register, formState: { errors } } = form
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Nom complet" error={errors.fullName?.message}>
        {(props) => <Input {...props} autoFocus autoComplete="off" {...register('fullName')} />}
      </Field>
      <Field label="Nom d'utilisateur" hint="Pour vous connecter, par exemple « amira »." error={errors.username?.message}>
        {(props) => <Input {...props} autoComplete="off" {...register('username')} />}
      </Field>
      <Field label="Mot de passe" hint="Au moins 8 caractères." error={errors.password?.message}>
        {(props) => <PasswordInput {...props} autoComplete="new-password" {...register('password')} />}
      </Field>
      <Field label="Confirmer le mot de passe" error={errors.confirmation?.message}>
        {(props) => <PasswordInput {...props} autoComplete="new-password" {...register('confirmation')} />}
      </Field>
    </div>
  )
}
