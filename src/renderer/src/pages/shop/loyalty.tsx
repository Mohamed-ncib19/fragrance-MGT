import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Gift, Plus } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import type { z } from 'zod'
import { loyaltyRuleSchema } from '@shared/schemas'
import type { ListedRule, LoyaltyRule } from '@shared/types'
import { api, call, showFieldErrors } from '@/lib/api'
import { plural, useFormat, volume } from '@/lib/format'
import { useUser } from '@/lib/session'
import { refreshShop, rulesQuery } from '@/lib/shop'
import { AmountField } from '@/components/amount-field'
import { EditSheet } from '@/components/edit-sheet'
import { EmptyState, ErrorState, ListSkeleton, PageHeader, Panel, StatusBadge } from '@/components/feedback'
import { Field } from '@/components/form'
import { SelectField } from '@/components/select-field'
import { MoreFields } from '@/components/more-fields'
import { LoyaltyDots } from '@/components/shop'
import { ToggleField } from '@/components/toggle-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/** The rule in one sentence, as it would be explained to a customer. */
function useRuleText(): (rule: LoyaltyRule) => { earn: string; reward: string } {
  const { money } = useFormat()
  return (rule) => {
    const kind = rule.distinctPerfumes ? ` ${rule.requiredCount > 1 ? 'différents' : ''}`.trimEnd() : ''
    const conditions = [
      rule.categoryName && `catégorie ${rule.categoryName}`,
      rule.minVolumeMilli !== null && `à partir de ${volume(rule.minVolumeMilli)}`,
      !rule.countsDiscounted && 'hors articles remisés',
      rule.validityDays !== null && `en ${plural(rule.validityDays, 'jour')}`
    ].filter(Boolean)
    const limits = [
      rule.rewardMaxVolumeMilli !== null && `${volume(rule.rewardMaxVolumeMilli)} maximum`,
      rule.rewardMaxPriceMillimes !== null && `${money(rule.rewardMaxPriceMillimes)} maximum`
    ].filter(Boolean)
    return {
      earn: `${plural(rule.requiredCount, 'parfum')}${kind} acheté${rule.requiredCount > 1 ? 's' : ''}${conditions.length ? `, ${conditions.join(', ')}` : ''}`,
      reward:
        rule.rewardLimit === 'undecided' ? 'Parfum offert à définir'
        : rule.rewardLimit === 'any' ? 'Le suivant offert, au choix du client'
        : `Le suivant offert, ${limits.join(', ')}`
    }
  }
}

export function LoyaltyPage() {
  const canManage = useUser().can('loyalty.manage')
  const text = useRuleText()
  const rules = useQuery(rulesQuery)
  const members = useQuery({ queryKey: ['loyalty-members'], queryFn: () => call(api.loyalty.members()) })
  const [editing, setEditing] = useState<ListedRule | 'new' | null>(null)
  const undecided = rules.data?.find((rule) => rule.rewardLimit === 'undecided')
  const isRunning = rules.data?.some((rule) => rule.isActive)
  return (
    <>
      <PageHeader
        title="Fidélité" description="Les achats comptent dès qu'un client est choisi à la caisse."
        actions={canManage && <Button variant="outline" onClick={() => setEditing('new')}><Plus />Nouvelle règle</Button>}
      />
      {undecided && !isRunning && (
        <section className="flex flex-wrap items-center gap-5 rounded-xl border border-gold/40 bg-accent p-6">
          <Gift className="size-9 shrink-0 text-gold" />
          <div className="min-w-64 flex-1">
            <h2 className="text-lg font-semibold">Une dernière décision avant de commencer</h2>
            <p className="mt-1 max-w-[62ch] text-sm">
              La règle « {undecided.name} » est prête. {canManage
                ? "Choisissez quel parfum peut être offert (n'importe lequel, ou un volume ou un prix maximum), puis activez-la."
                : 'Un administrateur doit choisir quel parfum peut être offert, puis activer la règle.'}
            </p>
          </div>
          {canManage && <Button onClick={() => setEditing(undecided)}>Choisir et activer</Button>}
        </section>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Panel guide="loyalty-members">
          <h2 className="border-b px-5 py-4 text-lg font-semibold">Clients en cours</h2>
          {members.isPending && <ListSkeleton />}
          {members.isError && <ErrorState error={members.error} onRetry={() => void members.refetch()} />}
          {members.data?.length === 0 && (
            <EmptyState title="Aucun client en cours" description={isRunning ? 'Choisissez un client à la caisse : ses achats apparaîtront ici.' : 'Les achats seront comptés à partir de la première règle active.'} />
          )}
          <ul className="divide-y">
            {members.data?.map((member) => (
              <li key={member.customerId} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3.5">
                <div className="min-w-40 flex-1">
                  <Link to={`/clients/${member.customerId}`} className="font-medium underline-offset-4 hover:underline">{member.fullName}</Link>
                  <p className="text-sm text-muted-foreground">{member.phone || 'Sans téléphone'}</p>
                </div>
                <div className="grid gap-1.5">
                  {member.progress.map((progress) => (
                    <div key={progress.ruleId}>
                      {member.progress.length > 1 && <p className="text-xs text-muted-foreground">{progress.ruleName}</p>}
                      <LoyaltyDots progress={progress} />
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel guide="loyalty-rules">
          <h2 className="border-b px-5 py-4 text-lg font-semibold">Règles</h2>
          {rules.isPending && <ListSkeleton rows={2} />}
          {rules.isError && <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />}
          <ul className="divide-y">
            {rules.data?.map((rule) => (
              <li key={rule.id} className="grid gap-2 px-5 py-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium">{rule.name}</p>
                  <StatusBadge tone={rule.isActive ? 'success' : 'neutral'}>{rule.isActive ? 'Active' : 'Inactive'}</StatusBadge>
                </div>
                <p>{text(rule).earn}</p>
                <p className="text-muted-foreground">{text(rule).reward}</p>
                {canManage && rule.isActive && rule.distinctPerfumes && rule.perfumesForSale < rule.requiredCount && (
                  <p className="rounded-lg bg-accent px-3 py-2 text-warning">
                    Il faut {rule.requiredCount} parfums différents et vous n'en vendez {rule.perfumesForSale === 0 ? 'aucun' : `que ${rule.perfumesForSale}`} :
                    un client ne peut pas y arriver. Ajoutez des parfums, ou modifiez la règle pour que chaque flacon compte.
                  </p>
                )}
                {canManage && <Button variant="outline" size="sm" className="mt-1 justify-self-start" aria-label={`Modifier la règle ${rule.name}`} onClick={() => setEditing(rule)}>Modifier</Button>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      {editing && <RuleSheet {...(editing !== 'new' && { rule: editing })} onClose={() => setEditing(null)} />}
    </>
  )
}

type RuleForm = z.input<typeof loyaltyRuleSchema>
const integer = (value: string): number | null => (value === '' ? null : Number(value))

function RuleSheet({ rule, onClose }: { rule?: ListedRule; onClose: () => void }) {
  const categories = useQuery({ queryKey: ['loyalty-categories'], queryFn: () => call(api.loyalty.categories()) })
  const { categoryName: _name, perfumesForSale: _count, ...values } = rule ?? { categoryName: null, perfumesForSale: 0 }
  const form = useForm<RuleForm>({
    resolver: zodResolver(loyaltyRuleSchema),
    defaultValues: {
      name: '', requiredCount: 4, distinctPerfumes: true, categoryId: null, minVolumeMilli: null, countsDiscounted: true, validityDays: null,
      rewardLimit: 'undecided', rewardMaxVolumeMilli: null, rewardMaxPriceMillimes: null, isActive: true, ...values,
      // Opened from the banner: the only thing missing is the choice below.
      ...(rule?.rewardLimit === 'undecided' && { isActive: true })
    }
  })
  const [limit, maxVolume, maxPrice] = useWatch({ control: form.control, name: ['rewardLimit', 'rewardMaxVolumeMilli', 'rewardMaxPriceMillimes'] })
  // The message about a missing limit sits on the choice, but typing the limit answers it.
  const { trigger } = form
  const { isSubmitted } = form.formState
  useEffect(() => {
    if (isSubmitted) void trigger('rewardLimit')
  }, [isSubmitted, maxVolume, maxPrice, trigger])
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (input: RuleForm) => call(api.loyalty.saveRule(input)),
    onSuccess: (saved) => {
      refreshShop()
      toast.success(saved.isActive ? `Règle « ${saved.name} » active` : `Règle « ${saved.name} » enregistrée, inactive`)
      onClose()
    },
    onError: (failure) => setError(showFieldErrors(failure, form.setError, ['name', 'requiredCount', 'rewardLimit', 'categoryId', 'validityDays']))
  })
  const { errors } = form.formState
  return (
    <EditSheet
      title={rule?.name ?? 'Nouvelle règle'} description="Les flacons déjà comptés le restent. Le nombre demandé s'applique tout de suite."
      error={error} pending={save.isPending} submitLabel="Enregistrer la règle" onClose={onClose}
      onSubmit={form.handleSubmit((input) => {
        setError(null)
        save.mutate(input)
      })}
    >
      <Field label="Nom de la règle" error={errors.name?.message}>
        {(props) => <Input {...props} autoComplete="off" {...form.register('name')} />}
      </Field>
      <div className="grid gap-5 border-t pt-5">
        <h3 className="font-semibold">Ce que le client achète</h3>
        <Field label="Nombre de parfums à acheter" hint="Le suivant est offert." error={errors.requiredCount?.message}>
          {(props) => <Input {...props} type="number" min={1} max={100} className="max-w-28" {...form.register('requiredCount', { valueAsNumber: true })} />}
        </Field>
        <ToggleField control={form.control} name="distinctPerfumes" label="Parfums tous différents" hint="Activé : le même parfum acheté deux fois compte une fois. Désactivé : chaque flacon compte." />
      </div>
      <div className="grid gap-5 border-t pt-5">
        <h3 className="font-semibold">Ce qui est offert</h3>
        <SelectField
          control={form.control} name="rewardLimit" label="Parfum offert"
          options={[
            { value: 'undecided', label: 'À décider (règle inactive)' }, { value: 'any', label: "N'importe quel parfum et volume" },
            { value: 'limited', label: 'Avec un volume ou un prix maximum' }
          ]}
        />
        {limit === 'limited' && (
          <div className="grid gap-5 sm:grid-cols-2">
            <AmountField control={form.control} name="rewardMaxVolumeMilli" kind="ml" label="Volume maximum" optional />
            <AmountField control={form.control} name="rewardMaxPriceMillimes" kind="money" label="Prix maximum" optional />
          </div>
        )}
      </div>
      <MoreFields
        label="Autres conditions" hint="Remises, catégorie, volume minimum et durée de validité."
        startOpen={!!rule && (!rule.countsDiscounted || rule.categoryId !== null || rule.minVolumeMilli !== null || rule.validityDays !== null)}
        hasError={!!(errors.categoryId ?? errors.minVolumeMilli ?? errors.validityDays)}
      >
        <ToggleField control={form.control} name="countsDiscounted" label="Compter les parfums achetés avec une remise" />
        <SelectField
          control={form.control} name="categoryId" label="Catégorie" numeric none="Tous les parfums"
          options={(categories.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))}
          {...(categories.data?.length === 0 && { disabled: true, hint: 'Aucune catégorie : tous les parfums comptent.' })}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <AmountField control={form.control} name="minVolumeMilli" kind="ml" label="Volume minimum" optional />
          <Field label="Validité, en jours" optional hint="Vide : les achats n'expirent pas." error={errors.validityDays?.message}>
            {(props) => <Input {...props} type="number" min={1} {...form.register('validityDays', { setValueAs: (v) => (typeof v === 'string' ? integer(v) : v) })} />}
          </Field>
        </div>
      </MoreFields>
      <div className="border-t pt-5">
        <ToggleField control={form.control} name="isActive" label="Règle active" hint="Les achats comptent à partir du moment où la règle est active." />
      </div>
    </EditSheet>
  )
}
