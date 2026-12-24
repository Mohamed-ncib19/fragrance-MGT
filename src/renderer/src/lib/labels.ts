import { DATE_FORMATS, formatDate } from '@shared/dates'
import { CURRENCIES, CURRENCY_CODES } from '@shared/money'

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
  'settings.updated': 'Paramètres modifiés'
}
export const actionLabel = (action: string): string => ACTIONS[action] ?? action

export const AUDIT_DOMAINS = [
  { value: 'all', label: 'Toutes les activités' },
  { value: 'auth', label: 'Connexions' },
  { value: 'user', label: 'Utilisateurs' },
  { value: 'role', label: 'Rôles' },
  { value: 'settings', label: 'Paramètres' }
] as const
