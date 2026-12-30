import { z } from 'zod'
import { DATE_FORMATS } from './dates'
import { FEATURE_KEYS } from './features'
import { CURRENCY_CODES } from './money'
import { PERIOD_PRESETS } from './period'
import { PERMISSION_KEYS } from './permissions'
import { internationalPhone } from './phone'
import { UNITS } from './quantity'

export const MOVEMENT_TYPES = [
  'initial', 'purchase', 'preparation_in', 'preparation_out', 'sale', 'sale_return', 'adjustment', 'loss', 'use'
] as const

/** Validation shared by the forms and by every IPC operation. */

/** Said when a rule has no message of its own: Zod would answer in English. */
z.config({
  customError: ({ input }) => (input === undefined || input === null || input === '' || Number.isNaN(input) ? 'À compléter' : 'Valeur invalide')
})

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

export const backupPlanSchema = preferencesSchema.pick({ autoBackup: true })
/** A copy for the owner's own conversation, on WhatsApp Web. */
export const whatsappSchema = z.object({
  phone: z.string().trim().min(1, 'Indiquez votre numéro WhatsApp').max(30, '30 caractères maximum').transform((typed, context) => {
    const number = internationalPhone(typed)
    if (number) return number
    context.addIssue({ code: 'custom', message: "Numéro invalide : 8 chiffres, ou l'indicatif du pays devant, par exemple +33" })
    return z.NEVER
  })
})
/** Path of a file dropped on the window, given by the preload script and never by the page. */
export const droppedFileSchema = z.object({ path: z.string().max(32_767) })
/** A backup already chosen and checked, named by its token and never by a path. */
export const restoreSchema = z.object({ token: z.uuid() })
export const confirmedRestoreSchema = restoreSchema.extend({ password: z.string().min(1, 'Saisissez votre mot de passe').max(128) })

/** Selling rules left to the administrator. Not asked by the setup wizard. */
export const salesRulesSchema = z.object({
  /** For people without "sales.discount". 0: they cannot give any discount. */
  discountMaxPercent: z
    .number('Indiquez un nombre').int('Nombre entier uniquement').min(0, 'Entre 0 et 100').max(100, 'Entre 0 et 100'),
  discountScope: z.enum(['line', 'sale', 'both']),
  /** Null: no time limit. */
  refundMaxDays: z
    .number('Indiquez un nombre').int('Nombre entier uniquement').min(0, 'Nombre de jours positif').max(3650, 'Délai trop long')
    .nullable()
})

/** Tax rules, left to the owner and their accountant. Not asked by the wizard. */
export const taxRulesSchema = z.object({
  /** Null: no tax shown anywhere. Prices always are what the customer pays. */
  vatPercent: z
    .number('Indiquez un nombre').int('Nombre entier uniquement').min(1, 'Entre 1 et 99, ou vide').max(99, 'Entre 1 et 99, ou vide')
    .nullable(),
  showTaxId: z.boolean()
})

export const settingsSchema = boutiqueSchema
  .extend(preferencesSchema.shape).extend(salesRulesSchema.shape).extend(taxRulesSchema.shape)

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

// ------------------------------------------------------------------ boutique

/** Made by the window once per form: sending it twice records it once. */
const clientRef = z.uuid()
const amount = z.number('Montant invalide').int().min(0, 'Montant invalide').max(1_000_000_000, 'Montant trop élevé')
const quantity = z
  .number('Quantité invalide').int().positive('Indiquez une quantité supérieure à zéro').max(1_000_000_000, 'Quantité trop élevée')
const threshold = z.number('Quantité invalide').int().min(0, 'Quantité invalide').max(1_000_000_000, 'Quantité trop élevée').nullable()
const day = z.iso.date('Date invalide')
const period = { from: day.optional(), to: day.optional() }
const reason = required(200, 'Indiquez la raison')

export const bottleSizeSchema = z.object({
  id: id.optional(),
  volumeMilli: quantity.max(10_000_000, '10 litres maximum'),
  /** The sale also removes one empty bottle of this size. */
  deductBottle: z.boolean(),
  isActive: z.boolean()
})

export const productSchema = z.object({
  id: id.optional(),
  name: required(80, 'Le nom du parfum est obligatoire'),
  /** Empty: a code is given automatically. */
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{0,19}$|^$/, 'Lettres, chiffres et tirets, 20 maximum'),
  brand: text(60),
  category: text(60),
  description: text(500),
  imageId: id.nullable(),
  loyaltyEligible: z.boolean(),
  thresholdMilli: threshold,
  prices: z
    .array(
      z.object({
        sizeId: id, priceMillimes: amount.min(1, 'Indiquez un prix'),
        /** What this bottle costs, declared by the owner. Null: leave as it is. */
        costMillimes: amount.nullable().default(null)
      })
    )
    .max(50),
  /** Day from which changed costs apply. Today when absent. */
  costsFrom: day.optional(),
  /** New perfumes only: what is already in the shop, recorded as a starting stock. */
  initialStockMilli: quantity.nullable().default(null)
})

export const stockItemSchema = z.object({
  id: id.optional(),
  kind: z.enum(['concentrate', 'alcohol', 'ingredient', 'bottle', 'packaging'], 'Choisissez un type'),
  name: required(80, "Le nom de l'article est obligatoire"),
  unit: z.enum(UNITS),
  thresholdMilli: threshold,
  /** New articles only, as for a perfume. */
  initialStockMilli: quantity.nullable().default(null)
})

export const supplierSchema = z.object({
  id: id.optional(),
  name: required(80, 'Le nom du fournisseur est obligatoire'),
  phone: text(30),
  notes: text(300)
})

export const receiveSchema = z.object({
  clientRef,
  type: z.enum(['purchase', 'initial']),
  supplierId: id.nullable(),
  reference: text(60),
  date: day,
  lines: z
    .array(z.object({ itemId: id, quantityMilli: quantity, costMillimes: amount.nullable() }))
    .min(1, 'Ajoutez au moins un article').max(100)
})

export const prepareSchema = z.object({
  clientRef,
  productId: id,
  producedMilli: quantity,
  note: text(200),
  lines: z.array(z.object({ itemId: id, quantityMilli: quantity })).min(1, 'Ajoutez au moins un ingrédient').max(50)
})

export const adjustSchema = z.object({
  itemId: id,
  countedMilli: z.number('Quantité invalide').int().min(0, 'Quantité invalide').max(1_000_000_000, 'Quantité trop élevée'),
  /** Quantity on screen when counting: refused if it has changed since. */
  expectedMilli: z.number().int(),
  reason
})

export const withdrawSchema = z.object({
  clientRef, itemId: id, quantityMilli: quantity, type: z.enum(['loss', 'use']), reason
})

export const movementQuerySchema = z.object({
  itemId: id.optional(),
  type: z.enum(MOVEMENT_TYPES).optional(),
  ...period,
  beforeId: id.optional(),
  limit: z.number().int().min(1).max(200).default(50)
})

export const customerSchema = z.object({
  id: id.optional(),
  fullName: required(80, 'Le nom du client est obligatoire'),
  phone: z.string().trim().max(30, '30 caractères maximum').regex(/^[+\d\s().-]*$/, 'Numéro invalide'),
  email: z.union([z.literal(''), z.email('Adresse e-mail invalide').max(120)]),
  notes: text(500)
})

const discount = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('percent'), value: z.number().int().min(1).max(10_000) }),
    z.object({ kind: z.literal('amount'), value: amount.min(1) })
  ])
  .nullable()

export const cartSchema = z.object({
  customerId: id.nullable(),
  lines: z
    .array(
      z.object({
        variantId: id,
        quantity: z.number().int().min(1).max(999),
        discount,
        /** Set when this bottle is the free one of a loyalty rule. */
        rewardRuleId: id.nullable()
      })
    )
    .max(100),
  discount
})

export const saleSchema = cartSchema.extend({
  clientRef,
  lines: cartSchema.shape.lines.min(1, 'Le panier est vide'),
  /** Total on screen: refused if a price has changed meanwhile. */
  expectedTotal: amount,
  /** Cash handed over, to work out the change. Null: exact amount. */
  receivedMillimes: amount.nullable()
})

export const featureSwitchSchema = z.object({ feature: z.enum(FEATURE_KEYS), enabled: z.boolean() })

export const saleQuerySchema = z.object({
  search: text(80).optional(),
  customerId: id.optional(),
  ...period,
  beforeId: id.optional(),
  limit: z.number().int().min(1).max(200).default(50)
})

export const refundSchema = z.object({
  clientRef,
  saleId: id,
  reason,
  lines: z
    .array(z.object({ saleItemId: id, quantity: z.number().int().min(1).max(999), restock: z.boolean() }))
    .min(1, 'Choisissez au moins un article')
})

export const loyaltyRuleSchema = z
  .object({
    id: id.optional(),
    name: required(60, 'Le nom de la règle est obligatoire'),
    requiredCount: z.number('Indiquez un nombre').int('Nombre entier uniquement').min(1, 'Au moins 1').max(100, '100 maximum'),
    distinctPerfumes: z.boolean(),
    /** Null: all perfumes. */
    categoryId: id.nullable(),
    /** Null: all of them. An empty list is refused, so that it never reads as "all". */
    productIds: z.array(id).min(1, 'Cochez au moins un parfum').max(1000).nullable(),
    minVolumeMilli: quantity.nullable(),
    volumes: z.array(quantity).min(1, 'Cochez au moins un volume').max(50).nullable(),
    countsDiscounted: z.boolean(),
    /** Null: progress never expires. */
    validityDays: z.number('Indiquez un nombre').int('Nombre entier uniquement').min(1, 'Au moins 1 jour').max(3650, 'Durée trop longue').nullable(),
    /** "undecided" until the administrator says what may be given away. */
    rewardLimit: z.enum(['undecided', 'any', 'limited']),
    rewardMaxVolumeMilli: quantity.nullable(),
    rewardMaxPriceMillimes: amount.min(1, 'Indiquez un prix').nullable(),
    /** The free bottle must be one that counts under the rule. */
    rewardInSelection: z.boolean(),
    /** False: a bottle counted by this rule is not counted by the others. */
    stacks: z.boolean(),
    isActive: z.boolean()
  })
  .refine((r) => !r.isActive || r.rewardLimit !== 'undecided', {
    path: ['rewardLimit'], message: 'Choisissez quel parfum peut être offert'
  })
  .refine((r) => r.rewardLimit !== 'limited' || r.rewardMaxVolumeMilli !== null || r.rewardMaxPriceMillimes !== null, {
    path: ['rewardLimit'], message: 'Indiquez un volume ou un prix maximum'
  })

// ------------------------------------------------------------------- finance

const positiveAmount = amount.min(1, 'Indiquez un montant')

export const openCashSchema = z.object({ clientRef, openingMillimes: amount, note: text(200) })

export const closeCashSchema = z
  .object({ id, countedMillimes: amount, leftMillimes: amount, note: text(200) })
  .refine((c) => c.leftMillimes <= c.countedMillimes, { path: ['leftMillimes'], message: 'Plus que le montant compté' })

export const cashQuerySchema = z.object({
  ...period, beforeId: id.optional(), limit: z.number().int().min(1).max(100).default(20)
})

export const cashMoveSchema = z.object({
  clientRef, direction: z.enum(['in', 'out']), amountMillimes: positiveAmount, reason
})

export const expenseSchema = z.object({
  clientRef,
  category: required(60, 'Indiquez une catégorie'),
  amountMillimes: positiveAmount,
  date: day,
  description: text(200),
  /** The money left the drawer: it is taken off the evening count. */
  fromDrawer: z.boolean()
})

export const periodSchema = z
  .object({ preset: z.enum(PERIOD_PRESETS), ...period })
  .refine((p) => p.preset !== 'custom' || (p.from && p.to), { path: ['from'], message: 'Choisissez les deux dates' })
  .refine((p) => !p.from || !p.to || p.from <= p.to, { path: ['to'], message: 'Avant la date de début' })
  .refine((p) => !p.from || !p.to || Number(p.to.slice(0, 4)) - Number(p.from.slice(0, 4)) <= 20, {
    path: ['from'], message: 'Période trop longue'
  })

export const JOURNAL_KINDS = ['sale', 'refund', 'expense', 'purchase', 'cash', 'difference'] as const

export const journalQuerySchema = periodSchema.safeExtend({
  kind: z.enum(JOURNAL_KINDS).optional(),
  offset: z.number().int().min(0).max(1_000_000).default(0),
  limit: z.number().int().min(1).max(200).default(50)
})

export const exportSchema = periodSchema.safeExtend({ format: z.enum(['pdf', 'xlsx']) })

export type PeriodQuery = z.infer<typeof periodSchema>
export type Boutique = z.infer<typeof boutiqueSchema>
export type Preferences = z.infer<typeof preferencesSchema>
export type SalesRules = z.infer<typeof salesRulesSchema>
export type Settings = z.infer<typeof settingsSchema>
export type Cart = z.infer<typeof cartSchema>
export type LoyaltyRuleInput = z.infer<typeof loyaltyRuleSchema>
export type SetupDraft = z.infer<typeof setupDraftSchema>
export type SetupInput = z.infer<typeof setupSchema>
export type PermissionOverride = z.infer<typeof overrides>[number]
