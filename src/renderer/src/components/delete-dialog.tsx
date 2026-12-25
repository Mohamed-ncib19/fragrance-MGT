import type { ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'

export const DeleteButton = ({ name, disabled = false, onClick }: { name: string; disabled?: boolean; onClick: () => void }) => (
  <Button
    type="button" variant="ghost" size="icon" title="Supprimer" aria-label={`Supprimer ${name}`} disabled={disabled}
    className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={onClick}
  >
    <Trash2 />
  </Button>
)

/** Says what goes and what stays, before deleting. `instead` offers a milder way out. */
export function DeleteDialog({ name, children, instead, onDelete, onClose }: {
  name: string
  children: ReactNode
  instead?: { label: string; onSelect: () => void } | undefined
  onDelete: () => void
  onClose: () => void
}) {
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Supprimer « {name} » ?</AlertDialogTitle>
          <AlertDialogDescription asChild><div className="grid gap-2">{children}</div></AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          {instead && <AlertDialogAction variant="outline" onClick={instead.onSelect}>{instead.label}</AlertDialogAction>}
          <AlertDialogAction variant="destructive" onClick={onDelete}>Supprimer</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
