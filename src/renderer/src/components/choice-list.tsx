import { useState } from 'react'
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form'
import { nameKey } from '@shared/text'
import { plural } from '@/lib/format'
import { SearchInput } from '@/components/shop'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

interface Choice {
  value: number
  label: string
  note?: string
}

/** Several things to tick among a list, with a search once it gets long. */
export function ChoiceList<T extends FieldValues, Out>({ control, name, label, choices, empty }: {
  control: Control<T, unknown, Out>
  name: Path<T>
  label: string
  choices: readonly Choice[]
  empty: string
}) {
  const [search, setSearch] = useState('')
  const shown = choices.filter((choice) => nameKey(choice.label).includes(nameKey(search)))
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const chosen: number[] = field.value ?? []
        return (
          <fieldset className="grid min-w-0 gap-2">
            <legend className="sr-only">{label}</legend>
            {choices.length > 8 && (
              <SearchInput value={search} onChange={setSearch} label={`Rechercher, ${label.toLowerCase()}`} placeholder="Rechercher" className="max-w-none" />
            )}
            <ul className="relative max-h-56 divide-y overflow-y-auto rounded-lg border">
              {shown.map((choice) => (
                <li key={choice.value}>
                  <Label className="gap-3 px-3 py-2.5 font-normal hover:bg-muted">
                    <Checkbox
                      checked={chosen.includes(choice.value)}
                      onCheckedChange={(next) => field.onChange(next === true ? [...chosen, choice.value] : chosen.filter((value) => value !== choice.value))}
                    />
                    <span className="min-w-0 flex-1 truncate">{choice.label}</span>
                    {choice.note && <span className="text-xs text-muted-foreground">{choice.note}</span>}
                  </Label>
                </li>
              ))}
              {shown.length === 0 && <li className="px-3 py-2.5 text-sm text-muted-foreground">{choices.length === 0 ? empty : 'Aucun résultat.'}</li>}
            </ul>
            <p className={fieldState.error ? 'text-[0.8rem] text-destructive' : 'text-[0.8rem] text-muted-foreground'}>
              {fieldState.error?.message ?? (chosen.length === 0 ? 'Rien de coché' : plural(chosen.length, 'coché'))}
            </p>
          </fieldset>
        )
      }}
    />
  )
}
