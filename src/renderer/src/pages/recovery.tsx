import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { AppState, StartupStatus } from '@shared/types'
import { api, call, errorMessage } from '@/lib/api'
import { appStateQuery, queryClient } from '@/lib/session'
import { SubmitButton } from '@/components/feedback'
import { Field, FormError } from '@/components/form'
import { UpdatePanel } from '@/components/update-panel'
import { PickBackup } from '@/components/pick-backup'
import { EntryLayout, Wordmark } from '@/components/layout/entry-layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const CONFIRMATION = 'NOUVELLE BASE'

const MESSAGES: Partial<Record<StartupStatus, { title: string; text: string }>> = {
  database_missing: {
    title: 'La base de données est introuvable',
    text: "Une boutique a déjà été configurée sur cet ordinateur, mais son fichier de données n'est plus à sa place. S'il a été déplacé, remettez-le dans le dossier « data », puis réessayez."
  },
  database_corrupt: {
    title: 'La base de données est endommagée',
    text: "Le fichier ne peut pas être lu. L'application n'y a pas touché. Conservez une copie du dossier de données avant toute autre action."
  },
  database_too_new: {
    title: "Mettez l'application à jour",
    text: "Vos données sont intactes. Elles ont été enregistrées par une version plus récente de Misk Fragrance : installez la dernière version pour les ouvrir."
  },
  migration_failed: {
    title: "La mise à jour des données n'a pas abouti",
    text: "Vos données sont intactes : les changements ont été annulés. Réessayez. Si le problème persiste, envoyez le dossier « logs » à votre support."
  }
}

/** Shown instead of starting over when the data cannot be opened. */
export function RecoveryPage({ state }: { state: AppState }) {
  const [typed, setTyped] = useState('')
  const apply = (next: AppState): void => {
    queryClient.setQueryData(appStateQuery.queryKey, next)
  }
  const retry = useMutation({ mutationFn: () => call(api.recovery.retry()), onSuccess: apply })
  const restart = useMutation({
    mutationFn: () => call(api.recovery.startFresh({ confirmation: CONFIRMATION })),
    onSuccess: apply
  })
  const message = MESSAGES[state.status]
  /** Newer data is intact: only a newer application may touch it. */
  const canReplace = state.status !== 'database_too_new'
  const isCuredByUpdate = state.status === 'database_too_new' || state.status === 'migration_failed'
  const updates = (
    <div className="mt-8 border-t pt-6">
      <UpdatePanel read={api.recovery.updateState} check={api.recovery.checkUpdate} install={api.recovery.installUpdate} />
    </div>
  )

  return (
    <EntryLayout side={<Wordmark />}>
      <h1 className="text-3xl font-semibold tracking-tight">{message?.title}</h1>
      <p className="mt-3 max-w-[62ch] text-muted-foreground">{message?.text}</p>
      <dl className="mt-6 text-sm">
        <dt className="font-medium">Dossier de données</dt>
        <dd className="mt-1 break-all text-muted-foreground">{state.dataFolder}</dd>
      </dl>
      <div className="mt-6 flex flex-wrap gap-3">
        <SubmitButton type="button" size="lg" pending={retry.isPending} onClick={() => retry.mutate()}>
          Réessayer
        </SubmitButton>
        <Button size="lg" variant="outline" onClick={() => void api.recovery.openDataFolder()}>
          Ouvrir le dossier
        </Button>
      </div>
      {isCuredByUpdate && updates}
      {canReplace && (
        <section className="mt-8 grid gap-3 border-t pt-6">
          <div>
            <h2 className="font-medium">Restaurer une sauvegarde</h2>
            <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">
              La liste s'ouvre sur les sauvegardes de cet ordinateur. Prenez la plus récente, ou celle de votre clé USB. Ce qui reste des données actuelles est mis de côté.
            </p>
          </div>
          <PickBackup pick={api.recovery.pickBackup} restore={api.recovery.restore} />
        </section>
      )}
      {!isCuredByUpdate && updates}
      {canReplace && (
        <form
          className="mt-8 grid max-w-md gap-4 border-t pt-6"
          onSubmit={(event) => {
            event.preventDefault()
            restart.mutate()
          }}
        >
          <div>
            <h2 className="font-medium">Repartir d'une base vide</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              En dernier recours. Les fichiers actuels sont mis de côté dans le dossier de données, pas supprimés.
            </p>
          </div>
          <Field label={`Tapez ${CONFIRMATION} pour confirmer`}>
            {(props) => <Input {...props} value={typed} onChange={(event) => setTyped(event.target.value)} />}
          </Field>
          <FormError message={restart.error && errorMessage(restart.error)} />
          <SubmitButton
            variant="destructive" className="justify-self-start" pending={restart.isPending}
            disabled={typed !== CONFIRMATION}
          >
            Créer une base vide
          </SubmitButton>
        </form>
      )}
    </EntryLayout>
  )
}
