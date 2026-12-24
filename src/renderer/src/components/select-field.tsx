import type { ReactNode } from 'react'
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form'
import { Field } from '@/components/form'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

interface Option {
  value: string
  label: ReactNode
  disabled?: boolean
}

/** Radix refuses an empty value: this one stands for "no choice". */
const NONE = 'none'

/** Select bound to React Hook Form. `numeric` stores the value as a number, `none` allows null. */
export function SelectField<T extends FieldValues, Out>({
  control, name, label, hint, options, numeric = false, disabled = false, placeholder = 'Choisir…', none
}: {
  control: Control<T, unknown, Out>
  name: Path<T>
  label: string
  hint?: string
  options: readonly Option[]
  numeric?: boolean
  disabled?: boolean
  placeholder?: string
  none?: string
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} error={fieldState.error?.message} {...(hint && { hint })}>
          {(props) => (
            <Select
              value={field.value ? String(field.value) : none ? NONE : ''}
              onValueChange={(value) => field.onChange(value === NONE ? null : numeric ? Number(value) : value)}
              disabled={disabled}
            >
              <SelectTrigger {...props} ref={field.ref} onBlur={field.onBlur}>
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent position="popper">
                {none && <SelectItem value={NONE}>{none}</SelectItem>}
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
