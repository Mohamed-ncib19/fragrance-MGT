import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { formatDateTime } from '@shared/dates'
import type { AppState, BackupPreview } from '@shared/types'
import { ApiError, errorMessage } from '@/lib/api'
import { plural } from '@/lib/format'
import { adoptRestored } from '@/lib/session'
import { SubmitButton } from '@/components/feedback'
import { Field, FormError, PasswordInput } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const moment = (at: number): string => formatDateTime(new Date(at))

/**
 * Last look before the data is replaced. The password is asked only when there
 * is data to lose; on a new or broken computer nobody could give one.
 */
export function RestoreDialog({
  preview, restore, onClose
}: {
  preview: BackupPreview
  restore: (password: string) => Promise<AppState>
  onClose: () => void
}) {
  const [password, setPassword] = useState('')
  const replaces = preview.missingSales !== null
  const run = useMutation({
    mutationFn: () => restore(password),
    onSuccess: (state) => {
      adoptRestored(state)
      toast.success('Données restaurées')
    }
  })
  const wrongPassword = run.error instanceof ApiError ? run.error.fields.password : undefined
  const missing = preview.missingSales ?? 0

  return (
    <Dialog open onOpenChange={(open) => !open && !run.isPending && onClose()}>
      <DialogContent className="gap-5 p-6" showCloseButton={!run.isPending}>
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Restaurer cette sauvegarde ?</DialogTitle>
          <DialogDescription>
            {replaces ? 'Toutes les données de la boutique reviendront à ce moment-là.' : 'Vous retrouverez la boutique telle qu\'elle était à ce moment-là.'}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          <dt className="text-muted-foreground">Boutique</dt>
          <dd className="font-medium">{preview.boutique}</dd>
          <dt className="text-muted-foreground">Sauvegarde du</dt>
          <dd className="font-medium">{moment(preview.createdAt)}</dd>
          <dt className="text-muted-foreground">Contenu</dt>
          <dd>
            {plural(preview.products, 'parfum')}, {plural(preview.customers, 'client')}, {plural(preview.sales, 'vente')}
            {preview.lastSaleAt !== null && <span className="block text-muted-foreground">Dernière vente le {moment(preview.lastSaleAt)}</span>}
          </dd>
        </dl>
        {replaces && (
          <div className="flex gap-3 rounded-lg bg-warning/10 px-4 py-3">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
            <p>
              {missing > 0 && (
                <strong className="font-semibold">
                  {missing > 1 ? `${missing} ventes ne sont pas dans cette sauvegarde et disparaîtront.` : "1 vente n'est pas dans cette sauvegarde et disparaîtra."}{' '}
                </strong>
              )}
              Vos données actuelles sont d'abord copiées sur cet ordinateur : vous pourrez y revenir.
            </p>
          </div>
        )}
        {!preview.hasImages && <p className="text-muted-foreground">Cette copie ne contient pas les photos. Celles de cet ordinateur restent en place.</p>}
        <form
          noValidate className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            run.mutate()
          }}
        >
          {replaces && (
            <Field label="Votre mot de passe actuel" error={wrongPassword}>
              {(props) => <PasswordInput {...props} autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
          )}
          <p className="text-muted-foreground">Vous vous reconnecterez ensuite avec les comptes et les mots de passe de cette date.</p>
          <FormError message={run.error && !wrongPassword ? errorMessage(run.error) : null} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={run.isPending} onClick={onClose}>Annuler</Button>
            <SubmitButton variant={replaces ? 'destructive' : 'default'} pending={run.isPending} disabled={replaces && password === ''}>
              {run.isPending ? 'Restauration en cours' : 'Restaurer'}
            </SubmitButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
