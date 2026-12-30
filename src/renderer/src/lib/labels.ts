import { DATE_FORMATS, formatDate } from '@shared/dates'
import { CURRENCIES, CURRENCY_CODES } from '@shared/money'
import type { Unit } from '@shared/quantity'
import type { BackupKind, JournalKind, MovementType } from '@shared/types'

export { KIND_LABELS } from '@shared/labels'

const example = new Date(2026, 2, 8)

export const CURRENCY_OPTIONS = CURRENCY_CODES.map((code) => ({ value: code, label: CURRENCIES[code].label }))
export const DATE_FORMAT_OPTIONS = DATE_FORMATS.map((format) => ({ value: format, label: formatDate(example, format) }))
export const RECEIPT_OPTIONS = [
  { value: '80mm', label: 'Ticket 80 mm' },
  { value: '58mm', label: 'Ticket 58 mm' },
  { value: 'A4', label: 'Feuille A4' }
] as const
export const BACKUP_OPTIONS = [
  { value: 'daily', label: 'Chaque jour' },
  { value: 'weekly', label: 'Chaque semaine' },
  { value: 'off', label: 'Jamais' }
] as const

export const UNIT_LABELS: Record<Unit, string> = { ml: 'Millilitres', g: 'Grammes', piece: 'Unités' }
export const MOVEMENT_LABELS: Record<MovementType, string> = {
  initial: 'Stock de départ', purchase: 'Achat', preparation_in: 'Préparation', preparation_out: 'Ingrédient utilisé', sale: 'Vente',
  sale_return: 'Retour client', adjustment: 'Correction', loss: 'Perte', use: 'Utilisation'
}

export const JOURNAL_LABELS: Record<JournalKind, string> = {
  sale: 'Vente', refund: 'Remboursement', expense: 'Dépense', purchase: 'Achat de stock', cash: 'Caisse', difference: 'Écart de caisse'
}

export const BACKUP_KIND_LABELS: Record<BackupKind, string> = {
  manual: 'Manuelle', auto: 'Automatique', restore: 'Avant une restauration', migration: 'Avant une mise à jour des données',
  update: "Avant une mise à jour de l'application"
}

/** Audit actions as a person would say them. */
const ACTIONS: Record<string, string> = {
  'setup.completed': 'Boutique configurée',
  'auth.logged_in': 'Connexion',
  'auth.logged_out': 'Déconnexion',
  'auth.login_failed': 'Connexion refusée',
  'auth.password_changed': 'Mot de passe changé',
  'auth.password_check_failed': 'Mot de passe actuel erroné',
  'auth.owner_recovered': 'Accès rétabli par code de secours',
  'auth.recovery_failed': 'Code de secours refusé',
  'auth.recovery_code_renewed': 'Code de secours renouvelé',
  'user.created': 'Utilisateur créé',
  'user.updated': 'Utilisateur modifié',
  'user.rights_changed': 'Droits modifiés',
  'user.activated': 'Compte réactivé',
  'user.deactivated': 'Compte désactivé',
  'user.password_reset': 'Mot de passe réinitialisé',
  'role.created': 'Rôle créé',
  'role.updated': 'Rôle modifié',
  'role.removed': 'Rôle supprimé',
  'settings.updated': 'Paramètres modifiés',
  'settings.feature_on': 'Fonction activée',
  'settings.feature_off': 'Fonction désactivée',
  'size.created': 'Volume ajouté',
  'size.updated': 'Volume modifié',
  'size.removed': 'Volume supprimé',
  'product.created': 'Parfum ajouté',
  'product.updated': 'Parfum modifié',
  'product.activated': 'Parfum remis en vente',
  'product.deactivated': 'Parfum retiré de la vente',
  'product.removed': 'Parfum supprimé',
  'stock.item_created': 'Article ajouté',
  'stock.item_updated': 'Article modifié',
  'stock.item_activated': 'Article réactivé',
  'stock.item_deactivated': 'Article désactivé',
  'stock.item_removed': 'Article supprimé',
  'stock.received': 'Entrée de stock',
  'stock.prepared': 'Parfum préparé',
  'stock.adjusted': 'Stock corrigé',
  'stock.lost': 'Perte de stock',
  'stock.used': 'Utilisation de stock',
  'cost.declared': 'Coût déclaré',
  'expense.created': 'Dépense enregistrée',
  'expense.cancelled': 'Dépense annulée',
  'cash.opened': 'Caisse ouverte',
  'cash.closed': 'Caisse fermée',
  'cash.entered': 'Argent ajouté à la caisse',
  'cash.withdrawn': 'Argent retiré de la caisse',
  'report.exported': 'Rapport exporté',
  'backup.created': 'Sauvegarde créée',
  'backup.configured': 'Sauvegardes réglées',
  'backup.restored': 'Données restaurées',
  'update.started': "Mise à jour de l'application lancée",
  'supplier.created': 'Fournisseur ajouté',
  'supplier.updated': 'Fournisseur modifié',
  'supplier.removed': 'Fournisseur supprimé',
  'customer.created': 'Client ajouté',
  'customer.updated': 'Client modifié',
  'customer.activated': 'Client réactivé',
  'customer.deactivated': 'Client désactivé',
  'customer.removed': 'Client supprimé',
  'loyalty.rule_created': 'Règle de fidélité créée',
  'loyalty.rule_updated': 'Règle de fidélité modifiée',
  'sale.completed': 'Vente encaissée',
  'sale.refunded': 'Vente remboursée'
}
export const actionLabel = (action: string): string => ACTIONS[action] ?? action

export const AUDIT_DOMAINS = [
  { value: 'all', label: 'Toutes les activités' },
  { value: 'auth', label: 'Connexions' },
  { value: 'sale', label: 'Ventes' },
  { value: 'cash', label: 'Caisse' },
  { value: 'expense', label: 'Dépenses' },
  { value: 'cost', label: 'Coûts' },
  { value: 'report', label: 'Rapports' },
  { value: 'product', label: 'Parfums' },
  { value: 'size', label: 'Volumes' },
  { value: 'stock', label: 'Stock' },
  { value: 'supplier', label: 'Fournisseurs' },
  { value: 'customer', label: 'Clients' },
  { value: 'loyalty', label: 'Fidélité' },
  { value: 'user', label: 'Utilisateurs' },
  { value: 'role', label: 'Rôles' },
  { value: 'settings', label: 'Paramètres' },
  { value: 'backup', label: 'Sauvegardes' },
  { value: 'update', label: 'Mises à jour' }
] as const
