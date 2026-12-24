import type { ReactNode } from 'react'
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form'
import { Field } from '@/components/form'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

interface Option {
  value: string
  label: ReactNode
  disabled?: boolean
}

/** Select bound to React Hook Form. `numeric` stores the value as a number. */
export function SelectField<T extends FieldValues, Out>({
  control, name, label, hint, options, numeric = false, disabled = false, placeholder = 'Choisir…'
}: {
  control: Control<T, unknown, Out>
  name: Path<T>
  label: string
  hint?: string
  options: readonly Option[]
  numeric?: boolean
  disabled?: boolean
  placeholder?: string
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} error={fieldState.error?.message} {...(hint && { hint })}>
          {(props) => (
            <Select
              value={field.value ? String(field.value) : ''}
              onValueChange={(value) => field.onChange(numeric ? Number(value) : value)}
              disabled={disabled}
            >
              <SelectTrigger {...props} ref={field.ref} onBlur={field.onBlur}>
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent position="popper">
                {options.map((option) => (
                  <SelectItem key={option.value} value={option.value} disabled={option.disabled ?? false}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
    />
  )
}
