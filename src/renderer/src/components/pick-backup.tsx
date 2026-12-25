import { useMutation } from '@tanstack/react-query'
import { ArchiveRestore } from 'lucide-react'
import type { Result } from '@shared/result'
import type { AppState, BackupPreview } from '@shared/types'
import { call, errorMessage } from '@/lib/api'
import { SubmitButton } from '@/components/feedback'
import { FormError } from '@/components/form'
import { RestoreDialog } from '@/components/restore-dialog'

/** Chooses a backup file, then shows what it holds. For computers without usable data. */
export function PickBackup({
  pick, restore
}: {
  pick: () => Promise<Result<BackupPreview | null>>
  restore: (input: { token: string }) => Promise<Result<AppState>>
}) {
  const choose = useMutation({ mutationFn: () => call(pick()) })
  const preview = choose.data
  return (
    <div className="grid justify-items-start gap-3">
      <SubmitButton type="button" variant="outline" pending={choose.isPending} onClick={() => choose.mutate()}>
        {!choose.isPending && <ArchiveRestore />}
        Choisir une sauvegarde
      </SubmitButton>
      <FormError message={choose.error && errorMessage(choose.error)} />
      {preview && (
        <RestoreDialog preview={preview} restore={() => call(restore({ token: preview.token }))} onClose={() => choose.reset()} />
      )}
    </div>
  )
}
