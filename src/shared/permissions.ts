/**
 * The full list of permissions. Keys are stored in the database: never rename
 * one, only add. `sensitive` ones are highlighted in the role editor.
 */
export const PERMISSION_GROUPS = [
  {
    label: 'Tableau de bord',
    permissions: [{ key: 'dashboard.view', label: 'Voir le tableau de bord' }]
  },
  {
    label: 'Ventes',
    permissions: [
      { key: 'sales.view', label: "Voir l'historique des ventes" },
      { key: 'sales.create', label: 'Encaisser une vente' },
      { key: 'sales.discount', label: 'Accorder une remise au-delà de la limite', sensitive: true },
      { key: 'sales.cancel', label: 'Annuler ou rembourser une vente', sensitive: true }
    ]
  },
  {
    label: 'Parfums',
    permissions: [
      { key: 'products.view', label: 'Voir les parfums et leurs prix' },
      { key: 'products.manage', label: 'Créer et modifier les parfums et les prix' }
    ]
  },
  {
    label: 'Stock',
    permissions: [
      { key: 'stock.view', label: 'Voir le stock et ses mouvements' },
      { key: 'stock.create', label: 'Enregistrer des entrées et des préparations' },
      { key: 'stock.adjust', label: 'Corriger les quantités en stock', sensitive: true }
    ]
  },
  {
    label: 'Clients et fidélité',
    permissions: [
      { key: 'customers.view', label: 'Voir les clients' },
      { key: 'customers.manage', label: 'Créer, modifier et désactiver les clients' },
      { key: 'customers.delete', label: 'Supprimer un client', sensitive: true },
      { key: 'loyalty.manage', label: 'Régler le programme de fidélité' }
    ]
  },
  {
    label: 'Caisse, finances et rapports',
    permissions: [
      { key: 'cash.manage', label: 'Ouvrir la caisse le matin et la compter le soir' },
      { key: 'finance.view', label: 'Voir les coûts, les dépenses, les bénéfices et les écarts de caisse', sensitive: true },
      { key: 'finance.manage', label: "Déclarer les coûts, les dépenses et les entrées ou sorties d'argent", sensitive: true },
      { key: 'reports.view', label: "Voir et exporter les rapports, avec le chiffre d'affaires", sensitive: true }
    ]
  },
  {
    label: 'Administration',
    permissions: [
      { key: 'imports.manage', label: 'Importer des fichiers Excel et PDF', sensitive: true },
      { key: 'users.manage', label: 'Gérer les utilisateurs et les rôles', sensitive: true },
      { key: 'settings.manage', label: 'Modifier les paramètres de la boutique', sensitive: true },
      { key: 'backups.manage', label: 'Sauvegarder et restaurer les données', sensitive: true },
      { key: 'updates.manage', label: "Installer les mises à jour de l'application", sensitive: true },
      { key: 'audit.view', label: "Consulter le journal d'activité", sensitive: true }
    ]
  }
] as const satisfies readonly {
  label: string
  permissions: readonly { key: string; label: string; sensitive?: boolean }[]
}[]

export type PermissionKey = (typeof PERMISSION_GROUPS)[number]['permissions'][number]['key']

export const PERMISSION_KEYS = PERMISSION_GROUPS.flatMap((g) =>
  g.permissions.map((p) => p.key)
) as [PermissionKey, ...PermissionKey[]]

export const PERMISSION_LABELS = Object.fromEntries(
  PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => [p.key, p.label]))
) as Record<PermissionKey, string>

/** Roles created at setup. All but the administrator can then be edited. */
export const DEFAULT_ROLES: {
  name: string
  description: string
  grantsAll: boolean
  permissions: PermissionKey[]
}[] = [
  {
    name: 'Administrateur',
    description: 'Accès complet à toutes les fonctions.',
    grantsAll: true,
    permissions: []
  },
  {
    name: 'Responsable',
    description: 'Gère la boutique au quotidien, sans les comptes ni les sauvegardes.',
    grantsAll: false,
    permissions: [
      'dashboard.view', 'sales.view', 'sales.create', 'sales.discount', 'sales.cancel', 'products.view',
      'products.manage', 'stock.view', 'stock.create', 'stock.adjust', 'customers.view',
      'customers.manage', 'customers.delete', 'loyalty.manage', 'cash.manage', 'finance.view', 'finance.manage', 'reports.view'
    ]
  },
  {
    name: 'Vendeur',
    description: 'Encaisse les ventes, tient la caisse et suit les clients. Ne voit pas les finances.',
    grantsAll: false,
    permissions: ['sales.view', 'sales.create', 'products.view', 'customers.view', 'customers.manage', 'cash.manage']
  },
  {
    name: 'Gestionnaire de stock',
    description: 'Suit les quantités, les entrées et les préparations.',
    grantsAll: false,
    permissions: ['products.view', 'stock.view', 'stock.create', 'stock.adjust']
  }
]
