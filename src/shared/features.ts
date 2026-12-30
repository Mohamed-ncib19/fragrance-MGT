import type { PermissionKey } from './permissions'

/**
 * Parts of the application a boutique may do without. Turning one off hides it and
 * refuses its operations; nothing it recorded is erased. Keys are stored in the
 * database: never rename one, only add.
 */
export const FEATURES = [
  { key: 'boutique', label: 'Boutique', text: 'Vos parfums en vitrine, avec le stock en couleur.', off: 'Le stock reste visible dans « Parfums et stock ».' },
  { key: 'supplies', label: 'Fournitures', text: 'Compter vos flacons vides, vos ingrédients et vos boîtes.', off: 'Seul le stock de vos parfums est suivi.' },
  { key: 'customers', label: 'Clients', text: 'Retrouver vos clients et ce qu\'ils ont acheté.', off: 'La vente se fait sans choisir de client.' },
  { key: 'loyalty', label: 'Fidélité', text: 'Offrir un parfum après plusieurs achats.', off: 'Aucun parfum offert, et les achats faits pendant ce temps ne comptent pas.', needs: 'customers' },
  { key: 'cash', label: 'Caisse', text: 'Compter le tiroir matin et soir, et voir les écarts.', off: 'Les ventes s\'encaissent sans ouvrir ni compter le tiroir.' },
  { key: 'finance', label: 'Finances', text: 'Suivre vos coûts, vos dépenses et votre bénéfice.', off: 'Le bénéfice n\'est plus calculé ni affiché.' },
  { key: 'reports', label: 'Rapports', text: 'Des tableaux à emporter en Excel ou en PDF.', off: 'Les chiffres de l\'accueil restent.' }
] as const satisfies readonly { key: string; label: string; text: string; off: string; needs?: string }[]

export type FeatureKey = (typeof FEATURES)[number]['key']

export const FEATURE_KEYS = FEATURES.map((f) => f.key) as [FeatureKey, ...FeatureKey[]]
export const FEATURE_LABELS = Object.fromEntries(FEATURES.map((f) => [f.key, f.label])) as Record<FeatureKey, string>

/** Rights that mean nothing without the feature. */
const OF_PERMISSION: Partial<Record<PermissionKey, FeatureKey>> = {
  'customers.view': 'customers', 'customers.manage': 'customers', 'customers.delete': 'customers', 'loyalty.manage': 'loyalty',
  'cash.manage': 'cash', 'reports.view': 'reports'
}
export const featureOf = (permission: PermissionKey): FeatureKey | undefined => OF_PERMISSION[permission]

/** What is really on: one that needs another stops with it, and comes back with it. */
export function featuresOn(disabled: readonly string[]): Set<FeatureKey> {
  const isOn = (key: string): boolean => !disabled.includes(key)
  return new Set(FEATURES.filter((f) => isOn(f.key) && (!('needs' in f) || isOn(f.needs))).map((f) => f.key))
}
