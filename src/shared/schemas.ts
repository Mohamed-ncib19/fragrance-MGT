import { z } from 'zod'
import { DATE_FORMATS } from './dates'
import { CURRENCY_CODES } from './money'
import { PERMISSION_KEYS } from './permissions'

/** Validation shared by the forms and by every IPC operation. */

const text = (max: number) => z.string().trim().max(max, `${max} caractères maximum`)
const required = (max: number, message: string) => text(max).min(1, message)
const id = z.number().int().positive()
const permission = z.enum(PERMISSION_KEYS)

export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/, '3 à 32 caractères : lettres sans accent, chiffres, point ou tiret')

export const newPassword = z
  .string()
  .min(8, 'Au moins 8 caractères')
  .max(128, '128 caractères maximum')
  .refine((v) => v.trim().length > 0, 'Le mot de passe ne peut pas être vide')

export const boutiqueSchema = z.object({
  name: required(80, 'Le nom de la boutique est obligatoire'),
  phone: text(30),
  address: text(200),
  email: z.union([z.literal(''), z.email('Adresse e-mail invalide').max(120)]),
  taxId: text(40),
  currency: z.enum(CURRENCY_CODES),
  language: z.literal('fr'),
  logoId: id.nullable()
})

export const preferencesSchema = z.object({
  dateFormat: z.enum(DATE_FORMATS),
  receiptWidth: z.enum(['80mm', '58mm', 'A4']),
  receiptHeader: text(200),
  receiptFooter: text(200),
  autoBackup: z.enum(['off', 'daily', 'weekly']),
  lowStockDefault: z
    .number('Indiquez un nombre')
    .int('Nombre entier uniquement')
    .min(0, 'Le seuil ne peut pas être négatif')
    .max(100_000, 'Seuil trop élevé')
})

export const settingsSchema = boutiqueSchema.extend(preferencesSchema.shape)

export const adminSchema = z.object({
  fullName: required(80, 'Le nom complet est obligatoire'),
  username,
  password: newPassword
})

/** Wizard answers kept between launches. The password is never part of it. */
export const setupDraftSchema = z.object({
  step: z.number().int().min(0).max(2),
  boutique: boutiqueSchema.partial(),
  admin: z.object({ fullName: text(80), username: text(32) }).partial(),
  preferences: preferencesSchema.partial()
})

export const setupSchema = z.object({
  boutique: boutiqueSchema,
  admin: adminSchema,
  preferences: preferencesSchema
})

export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, "Saisissez votre nom d'utilisateur").max(64),
  password: z.string().min(1, 'Saisissez votre mot de passe').max(128)
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Saisissez votre mot de passe actuel').max(128),
  newPassword
})

export const recoverOwnerSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, "Saisissez votre nom d'utilisateur").max(64),
  recoveryCode: z.string().trim().min(1, 'Saisissez le code de secours').max(64),
  newPassword
})

const overrides = z.array(z.object({ permission, effect: z.enum(['allow', 'deny']) })).max(100)

export const createUserSchema = z.object({
  fullName: required(80, 'Le nom complet est obligatoire'),
  username,
  roleId: id,
  password: newPassword,
  overrides
})

export const updateUserSchema = z.object({
  id,
  fullName: required(80, 'Le nom complet est obligatoire'),
  username,
  roleId: id,
  overrides
})

export const roleInputSchema = z.object({
  name: required(50, 'Le nom du rôle est obligatoire'),
  description: text(200),
  permissions: z.array(permission).max(100)
})

export const auditQuerySchema = z.object({
  /** First part of the action name: "auth", "user", "role"… */
  domain: z.string().regex(/^[a-z_]+$/).max(40).optional(),
  actorId: id.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  beforeId: id.optional(),
  limit: z.number().int().min(1).max(200).default(50)
})

export const idSchema = z.object({ id })

export type Boutique = z.infer<typeof boutiqueSchema>
export type Preferences = z.infer<typeof preferencesSchema>
export type Settings = z.infer<typeof settingsSchema>
export type SetupDraft = z.infer<typeof setupDraftSchema>
export type SetupInput = z.infer<typeof setupSchema>
export type PermissionOverride = z.infer<typeof overrides>[number]
