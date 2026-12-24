import type { FormEventHandler, ReactNode } from 'react'
import { SubmitButton } from '@/components/feedback'
import { FormError } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'

/** Side panel holding a form: the list stays visible behind it. */
export function EditSheet({
  title, description, error, pending, submitLabel, onSubmit, onClose, children
}: {
  title: string
  description: string
  error?: string | null
  pending: boolean
  submitLabel: string
  onSubmit: FormEventHandler<HTMLFormElement>
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:sm:max-w-lg">
        <SheetHeader className="border-b p-6">
          <SheetTitle className="font-display text-2xl font-normal">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="grid flex-1 content-start gap-5 overflow-y-auto p-6">{children}</div>
          <div className="grid gap-3 border-t p-4 px-6">
            <FormError message={error} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
              <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
            </div>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
