import { useState } from 'react'
import { useWatch, type Control, type FieldErrors, type UseFormRegister, type UseFormSetValue } from 'react-hook-form'
import { ImagePlus } from 'lucide-react'
import type { z } from 'zod'
import type { boutiqueSchema, preferencesSchema, salesRulesSchema, taxRulesSchema } from '@shared/schemas'
import type { Result } from '@shared/result'
import type { LogoFile } from '@shared/types'
import { call, errorMessage } from '@/lib/api'
import { BACKUP_OPTIONS, CURRENCY_OPTIONS, DATE_FORMAT_OPTIONS, RECEIPT_OPTIONS } from '@/lib/labels'
import { Field } from '@/components/form'
import { SelectField } from '@/components/select-field'
import { ToggleField } from '@/components/toggle-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

/**
 * The same fields serve the setup wizard and the settings screen. Both hold the
 * flat settings shape, so the two cannot drift apart.
 */
export type SettingsForm = z.input<typeof boutiqueSchema> & z.input<typeof preferencesSchema>

/** The settings screen also holds the rules that the wizard does not ask. */
export type AllSettingsForm = SettingsForm & z.input<typeof salesRulesSchema> & z.input<typeof taxRulesSchema>

interface Props {
  register: UseFormRegister<SettingsForm>
  control: Control<SettingsForm>
  errors: FieldErrors<SettingsForm>
}

export const emptySettings: SettingsForm = {
  name: '', phone: '', address: '', email: '', taxId: '', currency: 'TND', language: 'fr', logoId: null,
  dateFormat: 'dd/MM/yyyy', receiptWidth: '80mm', receiptHeader: '', receiptFooter: '', autoBackup: 'daily',
  lowStockDefault: 5
}

export function LogoPicker({
  logo, pick, onChange
}: {
  logo: string | null
  pick: () => Promise<Result<LogoFile | null>>
  onChange: (logo: LogoFile | null) => void
}) {
  const [error, setError] = useState<string>()
  const choose = async (): Promise<void> => {
    setError(undefined)
    try {
      const chosen = await call(pick())
      if (chosen) onChange(chosen)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }
  return (
    <Field label="Logo" optional hint="PNG, JPEG ou WebP, 2 Mo maximum." error={error}>
      {(props) => (
        <div className="flex items-center gap-3">
          <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border bg-card">
            {logo ? <img src={logo} alt="Logo de la boutique" className="size-full object-contain" /> : <ImagePlus className="size-5 text-muted-foreground" />}
          </div>
          <Button {...props} type="button" variant="outline" onClick={choose}>
            {logo ? 'Changer le logo' : 'Choisir une image'}
          </Button>
          {logo && (
            <Button type="button" variant="ghost" onClick={() => onChange(null)}>
              Retirer
            </Button>
          )}
        </div>
      )}
    </Field>
  )
}

export function BoutiqueFields({
  register, control, errors, setValue, initialLogo, pickLogo
}: Props & {
  setValue: UseFormSetValue<SettingsForm>
  initialLogo: string | null
  pickLogo: () => Promise<Result<LogoFile | null>>
}) {
  const [picked, setPicked] = useState<LogoFile | null>(null)
  const logoId = useWatch({ control, name: 'logoId' })
  const logo = logoId === null ? null : (picked?.id === logoId ? picked.dataUrl : initialLogo)
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Nom de la boutique" error={errors.name?.message} className="sm:col-span-2">
        {(props) => <Input {...props} {...register('name')} />}
      </Field>
      <div className="sm:col-span-2">
        <LogoPicker
          logo={logo}
          pick={pickLogo}
          onChange={(next) => {
            setPicked(next)
            setValue('logoId', next?.id ?? null, { shouldDirty: true })
          }}
        />
      </div>
      <Field label="Téléphone" optional error={errors.phone?.message}>
        {(props) => <Input {...props} type="tel" {...register('phone')} />}
      </Field>
      <Field label="E-mail" optional error={errors.email?.message}>
        {(props) => <Input {...props} type="email" {...register('email')} />}
      </Field>
      <Field label="Adresse" optional error={errors.address?.message} className="sm:col-span-2">
        {(props) => <Input {...props} {...register('address')} />}
      </Field>
      <Field label="Matricule fiscal" optional error={errors.taxId?.message}>
        {(props) => <Input {...props} {...register('taxId')} />}
      </Field>
      <SelectField control={control} name="currency" label="Devise" options={CURRENCY_OPTIONS} />
    </div>
  )
}

export function PreferenceFields({ register, control, errors }: Props) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <SelectField control={control} name="dateFormat" label="Format des dates" options={DATE_FORMAT_OPTIONS} />
      <SelectField
        control={control} name="language" label="Langue" options={[{ value: 'fr', label: 'Français' }]}
      />
      <SelectField control={control} name="receiptWidth" label="Format des reçus" options={RECEIPT_OPTIONS} />
      <SelectField
        control={control} name="autoBackup" label="Sauvegarde automatique" options={BACKUP_OPTIONS}
        hint="Une copie de vos données, faite par l'application. Le dossier se choisit dans Sauvegardes."
      />
      <Field label="Texte en haut du reçu" optional error={errors.receiptHeader?.message}>
        {(props) => <Textarea {...props} rows={2} {...register('receiptHeader')} />}
      </Field>
      <Field label="Texte en bas du reçu" optional error={errors.receiptFooter?.message}>
        {(props) => <Textarea {...props} rows={2} {...register('receiptFooter')} />}
      </Field>
      <Field
        label="Alerte de stock bas" hint="Pour les flacons et emballages, en unités. Modifiable pour chaque article."
        error={errors.lowStockDefault?.message}
      >
        {(props) => (
          <Input {...props} type="number" min={0} className="max-w-32" {...register('lowStockDefault', { valueAsNumber: true })} />
        )}
      </Field>
    </div>
  )
}

interface RuleProps {
  register: UseFormRegister<AllSettingsForm>
  control: Control<AllSettingsForm>
  errors: FieldErrors<AllSettingsForm>
}

export function TaxFields({ register, control, errors }: RuleProps) {
  return (
    <div className="grid items-start gap-5 sm:grid-cols-2">
      <Field
        label="TVA comprise dans vos prix, en %" optional error={errors.vatPercent?.message}
        hint="Vide : aucune TVA. Vos prix ne changent pas : la TVA est affichée sur le reçu et retirée du bénéfice. Votre comptable connaît le taux."
      >
        {(props) => (
          <Input
            {...props} type="number" min={1} max={99} className="max-w-32"
            {...register('vatPercent', { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
          />
        )}
      </Field>
      <div className="sm:pt-6">
        <ToggleField control={control} name="showTaxId" label="Imprimer le matricule fiscal" hint="Sur chaque reçu, s'il est renseigné plus haut." />
      </div>
    </div>
  )
}

export function SalesRuleFields({ register, control, errors }: RuleProps) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field
        label="Remise maximum, en %" error={errors.discountMaxPercent?.message}
        hint="0 : aucune remise, sauf pour les personnes qui ont le droit de dépasser la limite."
      >
        {(props) => <Input {...props} type="number" min={0} max={100} className="max-w-32" {...register('discountMaxPercent', { valueAsNumber: true })} />}
      </Field>
      <SelectField
        control={control} name="discountScope" label="Remises possibles"
        options={[
          { value: 'both', label: 'Par article et sur le total' }, { value: 'line', label: 'Par article seulement' },
          { value: 'sale', label: 'Sur le total seulement' }
        ]}
      />
      <Field label="Délai de remboursement, en jours" optional hint="Vide : aucun délai, la boutique décide au cas par cas." error={errors.refundMaxDays?.message}>
        {(props) => (
          <Input
            {...props} type="number" min={0} className="max-w-32"
            {...register('refundMaxDays', { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })}
          />
        )}
      </Field>
    </div>
  )
}
