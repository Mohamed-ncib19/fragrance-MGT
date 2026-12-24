import { useId } from 'react'
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form'
import { Switch } from '@/components/ui/switch'

/** A yes/no choice, with what it changes written beside it. */
export function ToggleField<T extends FieldValues, Out>({ control, name, label, hint }: {
  control: Control<T, unknown, Out>
  name: Path<T>
  label: string
  hint?: string
}) {
  const id = useId()
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div className="flex items-start gap-3">
          <Switch id={id} className="mt-0.5" checked={!!field.value} onCheckedChange={field.onChange} ref={field.ref} {...(hint && { 'aria-describedby': `${id}-note` })} />
          <div>
            <label htmlFor={id} className="font-medium">{label}</label>
            {hint && <p id={`${id}-note`} className="text-[0.8rem] text-muted-foreground">{hint}</p>}
          </div>
        </div>
      )}
    />
  )
}
