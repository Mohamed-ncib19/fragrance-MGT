import { useState, type ComponentProps } from 'react'
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form'
import { cn } from 'cn'
import { CURRENCIES, formatAmount, parseMoney } from '@shared/money'
import { formatNumber, parseQuantity, type Unit } from '@shared/quantity'
import { useFormat } from '@/lib/format'
import { Field } from '@/components/form'
import { Input } from '@/components/ui/input'

type Kind = 'money' | Unit

/**
 * Types "45,5", stores 45500. Null when empty, NaN when unreadable, so that the
 * form's own validation reports it instead of a silent zero.
 */
export function AmountInput({
  value, onChange, kind, className, ...props
}: { value: number | null; onChange: (value: number | null) => void; kind: Kind } & Omit<ComponentProps<typeof Input>, 'value' | 'onChange'>) {
  const { currency } = useFormat()
  const read = (text: string): number | null =>
    text.trim() === '' ? null : ((kind === 'money' ? parseMoney(text, currency) : parseQuantity(text, kind)) ?? NaN)
  const write = (v: number | null): string => {
    if (v === null || Number.isNaN(v)) return ''
    return kind === 'money' ? formatAmount(v, currency) : formatNumber(v)
  }
  const [text, setText] = useState(() => write(value))
  const suffix = kind === 'money' ? CURRENCIES[currency].symbol : kind === 'piece' ? null : kind
  return (
    <div className="relative">
      <Input
        {...props} inputMode="decimal" autoComplete="off" className={cn(suffix && 'pr-10', className)}
        value={Object.is(read(text), value) ? text : write(value)}
        onChange={(event) => {
          setText(event.target.value)
          onChange(read(event.target.value))
        }}
        onBlur={(event) => {
          if (value !== null && !Number.isNaN(value)) setText(write(value))
          props.onBlur?.(event)
        }}
      />
      {suffix && (
        <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-sm text-muted-foreground">{suffix}</span>
      )}
    </div>
  )
}

export function AmountField<T extends FieldValues, Out>({
  control, name, kind, label, hint, optional = false, className, autoFocus = false
}: {
  control: Control<T, unknown, Out>
  name: Path<T>
  kind: Kind
  label: string
  hint?: string
  optional?: boolean
  className?: string
  autoFocus?: boolean
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field label={label} optional={optional} error={fieldState.error?.message} {...(hint && { hint })} {...(className && { className })}>
          {(props) => (
            <AmountInput {...props} kind={kind} autoFocus={autoFocus} value={field.value ?? null} onChange={field.onChange} onBlur={field.onBlur} ref={field.ref} />
          )}
        </Field>
      )}
    />
  )
}
