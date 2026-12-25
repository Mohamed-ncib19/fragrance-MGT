import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import type { Result } from '@shared/result'
import type { UpdateState } from '@shared/types'
import { call, errorMessage } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { queryClient, updateQuery } from '@/lib/session'
import { SubmitButton } from '@/components/feedback'
import { FormError } from '@/components/form'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog'

/** What the application is doing about new versions, and the only place to install one. */
export function UpdatePanel({
  read, check, install, blocked = null
}: {
  read?: () => Promise<Result<UpdateState>>
  check: () => Promise<Result<UpdateState>>
  install: () => Promise<Result<void>>
  /** Why installing must wait, e.g. a sale in progress. */
  blocked?: string | null
}) {
  const query = updateQuery(read)
  const { data: state } = useQuery(query)
  const [isAsking, setAsking] = useState(false)
  const look = useMutation({
    mutationFn: () => call(check()),
    onSuccess: (next) => queryClient.setQueryData(query.queryKey, next)
  })
  const start = useMutation({
    mutationFn: () => call(install()),
    onSettled: () => queryClient.invalidateQueries({ queryKey: query.queryKey })
  })
  if (!state) return null

  const { status, available, percent, problem } = state
  // The answer may come back before the application has finished closing.
  const isInstalling = status === 'installing' || start.isPending
  const error = start.error ?? look.error
  return (
    <section className="grid justify-items-start gap-4" aria-live="polite">
      <div>
        <h2 className="text-lg font-semibold">Mises à jour</h2>
        <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">
          {isInstalling
            ? "Vos données sont sauvegardées, puis l'application se ferme et se rouvre toute seule. N'éteignez pas l'ordinateur."
            : <Situation state={state} />}
        </p>
      </div>
      {status === 'downloading' && (
        <div
          role="progressbar" aria-label="Téléchargement" aria-valuenow={percent ?? 0} aria-valuemin={0} aria-valuemax={100}
          className="h-2 w-full max-w-md overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-gold transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${percent ?? 0}%` }} />
        </div>
      )}
      {available?.notes && (status === 'downloading' || status === 'ready') && <Notes text={available.notes} />}
      {problem && !isInstalling && <p className="max-w-[62ch] text-sm text-warning">{problem}</p>}
      {blocked && status === 'ready' && <p className="max-w-[62ch] text-sm text-warning">{blocked}</p>}
      <FormError message={error && errorMessage(error)} />
      {(status === 'ready' || isInstalling) && (
        <SubmitButton type="button" pending={isInstalling} disabled={!!blocked} onClick={() => setAsking(true)}>
          {isInstalling ? 'Installation en cours' : `Installer la version ${available?.version}`}
        </SubmitButton>
      )}
      {(status === 'idle' || status === 'current' || status === 'checking') && (
        <SubmitButton type="button" variant="outline" pending={status === 'checking'} onClick={() => look.mutate()}>
          {status === 'checking' ? 'Recherche en cours' : 'Rechercher une mise à jour'}
        </SubmitButton>
      )}
      <AlertDialog open={isAsking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Installer la version {available?.version} maintenant ?</AlertDialogTitle>
            <AlertDialogDescription>
              L'application se ferme une minute environ, puis se rouvre. Vos données sont sauvegardées avant, et restent en place.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Plus tard</AlertDialogCancel>
            <AlertDialogAction onClick={() => start.mutate()}>Installer et rouvrir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

function Situation({ state: { status, available, percent, checkedAt } }: { state: UpdateState }) {
  const { moment } = useFormat()
  const published = available?.publishedAt ? `, publiée le ${moment(available.publishedAt)}` : ''
  switch (status) {
    case 'unsupported':
      return "Cette copie n'a pas été installée avec le programme d'installation : elle ne peut pas se mettre à jour."
    case 'downloading':
      return `La version ${available?.version} se télécharge : ${percent ?? 0} %. Vous pouvez continuer à travailler.`
    case 'ready':
      return `La version ${available?.version}${published} est prête. Installez-la quand la boutique est calme : rien ne se fait sans vous.`
    case 'current':
      return `Vous avez la dernière version.${checkedAt ? ` Vérifié le ${moment(checkedAt)}.` : ''}`
    default:
      if (available) return `La version ${available.version} est publiée, mais son téléchargement n'a pas abouti.`
      return "L'application cherche une nouvelle version à l'ouverture, puis toutes les quatre heures."
  }
}

/** Notes are plain text: a title line, sentences, and lines starting with a dash. */
function Notes({ text }: { text: string }) {
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'))
  const points = lines.filter((line) => line.startsWith('- '))
  return (
    <div className="grid max-w-[62ch] gap-2 text-sm">
      <h3 className="font-medium">Ce qui change</h3>
      {lines.filter((line) => !line.startsWith('- ')).map((line) => <p key={line}>{line}</p>)}
      {points.length > 0 && <ul className="grid list-disc gap-1 pl-5">{points.map((line) => <li key={line}>{line.slice(2)}</li>)}</ul>}
    </div>
  )
}
