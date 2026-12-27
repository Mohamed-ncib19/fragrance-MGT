import {
  Banknote, Boxes, ChartColumn, Contact, Gift, Home, ReceiptText, SprayCan, Store, Wallet, type LucideIcon
} from 'lucide-react'
import type { PermissionKey } from '@shared/permissions'

export interface NavItem {
  to: string
  label: string
  /** Any one of these rights is enough. */
  permission?: PermissionKey | PermissionKey[]
}

/** Grouped by what one comes to do. The sale has its own button above. */
export const NAVIGATION: { label: string; items: (NavItem & { icon: LucideIcon })[] }[] = [
  {
    label: 'Chaque jour',
    items: [
      { to: '/', label: 'Accueil', icon: Home },
      { to: '/ventes', label: 'Ventes passées', icon: ReceiptText, permission: 'sales.view' },
      { to: '/caisse', label: 'Caisse', icon: Banknote, permission: ['cash.manage', 'finance.view'] }
    ]
  },
  {
    label: 'Produits',
    items: [
      { to: '/boutique', label: 'Boutique', icon: Store, permission: 'products.view' },
      { to: '/parfums', label: 'Parfums et stock', icon: SprayCan, permission: 'products.view' },
      { to: '/stock', label: 'Fournitures', icon: Boxes, permission: 'stock.view' }
    ]
  },
  {
    label: 'Clientèle',
    items: [
      { to: '/clients', label: 'Clients', icon: Contact, permission: 'customers.view' },
      { to: '/fidelite', label: 'Fidélité', icon: Gift, permission: 'customers.view' }
    ]
  },
  {
    label: 'Argent',
    items: [
      { to: '/finances', label: 'Finances', icon: Wallet, permission: 'finance.view' },
      { to: '/rapports', label: 'Rapports', icon: ChartColumn, permission: 'reports.view' }
    ]
  }
]

/** What is set once and rarely changed: one entry in the menu, one tab each. */
export const SETTINGS: NavItem[] = [
  { to: '/parametres', label: 'Général', permission: 'settings.manage' },
  { to: '/utilisateurs', label: 'Utilisateurs', permission: 'users.manage' },
  { to: '/roles', label: 'Rôles et droits', permission: 'users.manage' },
  { to: '/sauvegardes', label: 'Sauvegardes', permission: 'backups.manage' },
  { to: '/activite', label: "Journal d'activité", permission: 'audit.view' },
  { to: '/a-propos', label: 'Application', permission: 'updates.manage' }
]

/** Screen a path belongs to. Going from one customer to the next stays on the same one. */
export const screenOf = (pathname: string): string => (pathname.startsWith('/clients/') ? '/clients' : pathname)

export const allowed = <T extends NavItem>(items: T[], can: (permission: PermissionKey) => boolean): T[] =>
  items.filter((item) => !item.permission || [item.permission].flat().some(can))

/** Where the quantities of the perfumes are, for this person. */
export const stockScreen = (can: (permission: PermissionKey) => boolean): string => (can('products.view') ? '/parfums' : '/stock')
