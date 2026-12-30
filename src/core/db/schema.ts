import { sql } from 'drizzle-orm'
import {
  check, index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn
} from 'drizzle-orm/sqlite-core'
import type { DateFormat } from '@shared/dates'
import type { FeatureKey } from '@shared/features'
import type { CurrencyCode } from '@shared/money'
import type { PermissionKey } from '@shared/permissions'
import type { Unit } from '@shared/quantity'
import type { LoyaltyRuleInput, SalesRules, SetupDraft } from '@shared/schemas'
import type { BackupKind, MovementType, StockKind } from '@shared/types'

/** Conventions (units, suffixes, ledgers) are described in DATABASE.md. */

const id = () => integer('id').primaryKey({ autoIncrement: true })
const bool = (name: string) => integer(name, { mode: 'boolean' })

export const setupState = sqliteTable(
  'setup_state',
  {
    id: integer('id').primaryKey(),
    draft: text('draft', { mode: 'json' }).$type<SetupDraft>(),
    updatedAt: integer('updated_at'),
    completedAt: integer('completed_at')
  },
  (t) => [check('setup_state_single_row', sql`${t.id} = 1`)]
)

export const attachments = sqliteTable(
  'attachments',
  {
    id: id(),
    sha256: text('sha256').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    createdAt: integer('created_at').notNull()
  },
  (t) => [uniqueIndex('attachments_sha256_key').on(t.sha256)]
)

export const businessSettings = sqliteTable(
  'business_settings',
  {
    id: integer('id').primaryKey(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    email: text('email').notNull(),
    taxId: text('tax_id').notNull(),
    currency: text('currency').$type<CurrencyCode>().notNull(),
    language: text('language').$type<'fr'>().notNull(),
    logoId: integer('logo_id').references(() => attachments.id, { onDelete: 'restrict' }),
    dateFormat: text('date_format').$type<DateFormat>().notNull(),
    receiptWidth: text('receipt_width').$type<'80mm' | '58mm' | 'A4'>().notNull(),
    receiptHeader: text('receipt_header').notNull(),
    receiptFooter: text('receipt_footer').notNull(),
    autoBackup: text('auto_backup').$type<'off' | 'daily' | 'weekly'>().notNull(),
    /** Second place for the automatic backups: key, disk, network or synchronised folder. */
    backupFolder: text('backup_folder'),
    /** Digits with the country first. Empty: no copy goes by WhatsApp. */
    whatsappPhone: text('whatsapp_phone').notNull().default(''),
    /** Turned off by the owner. Listed this way, what a later version adds starts on. */
    disabledFeatures: text('disabled_features', { mode: 'json' }).$type<FeatureKey[]>().notNull().default([]),
    /** When the cash drawer was last turned back on. Null: it always was. */
    cashSince: integer('cash_since'),
    lowStockDefault: integer('low_stock_default').notNull(),
    discountMaxPercent: integer('discount_max_percent').notNull().default(0),
    discountScope: text('discount_scope').$type<SalesRules['discountScope']>().notNull().default('both'),
    refundMaxDays: integer('refund_max_days'),
    /** Tax already contained in the prices. Null: none. */
    vatPercent: integer('vat_percent'),
    showTaxId: bool('show_tax_id').notNull().default(true),
    updatedAt: integer('updated_at').notNull()
  },
  (t) => [
    check('business_settings_single_row', sql`${t.id} = 1`),
    check('business_settings_auto_backup', sql`${t.autoBackup} in ('off', 'daily', 'weekly')`),
    check('business_settings_low_stock', sql`${t.lowStockDefault} >= 0`)
  ]
)

export const roles = sqliteTable(
  'roles',
  {
    id: id(),
    name: text('name').notNull(),
    /** Lower-cased, accent-free name: blocks near-duplicates. */
    nameKey: text('name_key').notNull(),
    description: text('description').notNull(),
    isSystem: bool('is_system').notNull(),
    /** Administrator: also receives permissions added by future versions. */
    grantsAll: bool('grants_all').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (t) => [uniqueIndex('roles_name_key').on(t.nameKey)]
)

export const rolePermissions = sqliteTable(
  'role_permissions',
  {
    roleId: integer('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
    permission: text('permission').$type<PermissionKey>().notNull()
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permission] })]
)

export const users = sqliteTable(
  'users',
  {
    id: id(),
    fullName: text('full_name').notNull(),
    /** Stored trimmed and lower-cased. */
    username: text('username').notNull(),
    passwordHash: text('password_hash').notNull(),
    roleId: integer('role_id').notNull().references(() => roles.id, { onDelete: 'restrict' }),
    isOwner: bool('is_owner').notNull(),
    isActive: bool('is_active').notNull(),
    mustChangePassword: bool('must_change_password').notNull(),
    failedLogins: integer('failed_logins').notNull().default(0),
    lockedUntil: integer('locked_until'),
    recoveryCodeHash: text('recovery_code_hash'),
    lastLoginAt: integer('last_login_at'),
    /** When this person finished or skipped the guide. Null: show it at the next sign-in. */
    guideSeenAt: integer('guide_seen_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (t) => [
    uniqueIndex('users_username_key').on(t.username),
    uniqueIndex('users_single_owner').on(t.isOwner).where(sql`is_owner = 1`),
    index('users_role_idx').on(t.roleId),
    check('users_owner_active', sql`${t.isOwner} = 0 or ${t.isActive} = 1`)
  ]
)

export const userPermissions = sqliteTable(
  'user_permissions',
  {
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    permission: text('permission').$type<PermissionKey>().notNull(),
    effect: text('effect').$type<'allow' | 'deny'>().notNull()
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.permission] }),
    check('user_permissions_effect', sql`${t.effect} in ('allow', 'deny')`)
  ]
)

/** Append-only: triggers in the migrations refuse UPDATE and DELETE. */
export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: id(),
    at: integer('at').notNull(),
    action: text('action').notNull(),
    actorId: integer('actor_id').references(() => users.id, { onDelete: 'restrict' }),
    /** Name at the time, so renaming an account does not alter history. */
    actorName: text('actor_name').notNull(),
    entityType: text('entity_type'),
    entityId: integer('entity_id'),
    entityLabel: text('entity_label'),
    before: text('before', { mode: 'json' }).$type<unknown>(),
    after: text('after', { mode: 'json' }).$type<unknown>()
  },
  (t) => [
    index('audit_logs_at_idx').on(t.at),
    index('audit_logs_actor_idx').on(t.actorId, t.id),
    index('audit_logs_entity_idx').on(t.entityType, t.entityId)
  ]
)

// ----------------------------------------------------------------- catalogue
// What is deleted keeps its row: past sales, stock movements and purchases point
// at it. It is shown nowhere, and its name can be used again.

export const categories = sqliteTable(
  'categories',
  { id: id(), name: text('name').notNull(), nameKey: text('name_key').notNull() },
  (t) => [uniqueIndex('categories_name_key').on(t.nameKey)]
)

export const products = sqliteTable(
  'products',
  {
    id: id(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    brand: text('brand').notNull(),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'restrict' }),
    description: text('description').notNull(),
    imageId: integer('image_id').references(() => attachments.id, { onDelete: 'restrict' }),
    loyaltyEligible: bool('loyalty_eligible').notNull(),
    isActive: bool('is_active').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at')
  },
  (t) => [uniqueIndex('products_code').on(t.code).where(sql`${t.deletedAt} is null`), uniqueIndex('products_name_key').on(t.nameKey).where(sql`${t.deletedAt} is null`)]
)

/** Anything counted. A perfume is one item, in millilitres, whatever the bottle. */
export const stockItems = sqliteTable(
  'stock_items',
  {
    id: id(),
    kind: text('kind').$type<StockKind>().notNull(),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    unit: text('unit').$type<Unit>().notNull(),
    thresholdMilli: integer('threshold_milli'),
    productId: integer('product_id').references(() => products.id, { onDelete: 'restrict' }),
    isActive: bool('is_active').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at')
  },
  (t) => [
    uniqueIndex('stock_items_name_key').on(t.kind, t.nameKey).where(sql`${t.deletedAt} is null`),
    uniqueIndex('stock_items_product').on(t.productId),
    check('stock_items_kind', sql`${t.kind} in ('perfume', 'concentrate', 'alcohol', 'ingredient', 'bottle', 'packaging')`),
    check('stock_items_unit', sql`${t.unit} in ('ml', 'g', 'piece')`),
    check('stock_items_perfume', sql`(${t.kind} = 'perfume') = (${t.productId} is not null)`)
  ]
)

export const bottleSizes = sqliteTable(
  'bottle_sizes',
  {
    id: id(),
    volumeMilli: integer('volume_milli').notNull(),
    deductBottle: bool('deduct_bottle').notNull(),
    /** Created the first time the size is set to deduct a bottle. */
    bottleItemId: integer('bottle_item_id').references(() => stockItems.id, { onDelete: 'restrict' }),
    isActive: bool('is_active').notNull(),
    deletedAt: integer('deleted_at')
  },
  (t) => [
    uniqueIndex('bottle_sizes_volume').on(t.volumeMilli).where(sql`${t.deletedAt} is null`),
    check('bottle_sizes_positive', sql`${t.volumeMilli} > 0`),
    check('bottle_sizes_bottle', sql`${t.deductBottle} = 0 or ${t.bottleItemId} is not null`)
  ]
)

/** A perfume in a given bottle size, with its price: this is what is sold. */
export const productVariants = sqliteTable(
  'product_variants',
  {
    id: id(),
    productId: integer('product_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
    sizeId: integer('size_id').notNull().references(() => bottleSizes.id, { onDelete: 'restrict' }),
    priceMillimes: integer('price_millimes').notNull(),
    isActive: bool('is_active').notNull()
  },
  (t) => [
    uniqueIndex('product_variants_key').on(t.productId, t.sizeId),
    check('product_variants_price', sql`${t.priceMillimes} > 0`)
  ]
)

/**
 * What a bottle costs, as declared by the owner. Append-only: a change applies
 * from a date, so that past profits stay as they were. See costs.ts.
 */
export const variantCosts = sqliteTable(
  'variant_costs',
  {
    id: id(),
    variantId: integer('variant_id').notNull().references(() => productVariants.id, { onDelete: 'restrict' }),
    costMillimes: integer('cost_millimes').notNull(),
    effectiveFrom: text('effective_from').notNull(),
    at: integer('at').notNull(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' })
  },
  (t) => [
    index('variant_costs_variant_idx').on(t.variantId, t.id),
    check('variant_costs_positive', sql`${t.costMillimes} >= 0`)
  ]
)

// --------------------------------------------------------------------- stock

export const suppliers = sqliteTable(
  'suppliers',
  {
    id: id(),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    phone: text('phone').notNull(),
    notes: text('notes').notNull(),
    deletedAt: integer('deleted_at')
  },
  (t) => [uniqueIndex('suppliers_name_key').on(t.nameKey).where(sql`${t.deletedAt} is null`)]
)

/** One delivery (or opening stock). Its lines are stock movements. */
export const purchases = sqliteTable(
  'purchases',
  {
    id: id(),
    clientRef: text('client_ref').notNull(),
    supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'restrict' }),
    reference: text('reference').notNull(),
    at: integer('at').notNull(),
    businessDate: text('business_date').notNull(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' })
  },
  (t) => [uniqueIndex('purchases_client_ref').on(t.clientRef)]
)

/** One blending. Quantities are those really used: no formula is assumed. */
export const preparations = sqliteTable(
  'preparations',
  {
    id: id(),
    clientRef: text('client_ref').notNull(),
    productId: integer('product_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
    producedMilli: integer('produced_milli').notNull(),
    note: text('note').notNull(),
    at: integer('at').notNull(),
    businessDate: text('business_date').notNull(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' })
  },
  (t) => [
    uniqueIndex('preparations_client_ref').on(t.clientRef),
    check('preparations_produced', sql`${t.producedMilli} > 0`)
  ]
)

/** Append-only. The quantity on hand is the sum of this table, stored nowhere. */
export const stockMovements = sqliteTable(
  'stock_movements',
  {
    id: id(),
    itemId: integer('item_id').notNull().references(() => stockItems.id, { onDelete: 'restrict' }),
    quantityMilli: integer('quantity_milli').notNull(),
    type: text('type').$type<MovementType>().notNull(),
    at: integer('at').notNull(),
    businessDate: text('business_date').notNull(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    reason: text('reason').notNull(),
    /** Price paid for the whole line, when known. */
    costMillimes: integer('cost_millimes'),
    /** Protects single-line operations from a double click. */
    clientRef: text('client_ref'),
    purchaseId: integer('purchase_id').references(() => purchases.id, { onDelete: 'restrict' }),
    preparationId: integer('preparation_id').references(() => preparations.id, { onDelete: 'restrict' }),
    saleId: integer('sale_id').references(() => sales.id, { onDelete: 'restrict' }),
    refundId: integer('refund_id').references(() => saleRefunds.id, { onDelete: 'restrict' })
  },
  (t) => [
    index('stock_movements_item_idx').on(t.itemId, t.quantityMilli),
    index('stock_movements_date_idx').on(t.businessDate),
    index('stock_movements_sale_idx').on(t.saleId),
    uniqueIndex('stock_movements_client_ref').on(t.clientRef),
    check('stock_movements_not_zero', sql`${t.quantityMilli} <> 0`),
    check(
      'stock_movements_type',
      sql`${t.type} in ('initial', 'purchase', 'preparation_in', 'preparation_out', 'sale', 'sale_return', 'adjustment', 'loss', 'use')`
    ),
    check(
      'stock_movements_sign',
      sql`case when ${t.type} in ('initial', 'purchase', 'preparation_in', 'sale_return') then ${t.quantityMilli} > 0 when ${t.type} = 'adjustment' then 1 else ${t.quantityMilli} < 0 end`
    )
  ]
)

// ----------------------------------------------------------------- customers

export const customers = sqliteTable(
  'customers',
  {
    id: id(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    /** Digits only: finds "+216 98 123 456" from "98123456". */
    phoneKey: text('phone_key'),
    email: text('email').notNull(),
    notes: text('notes').notNull(),
    isActive: bool('is_active').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    /** Their purchases stay, under their name: the row is kept. */
    deletedAt: integer('deleted_at')
  },
  (t) => [uniqueIndex('customers_phone_key').on(t.phoneKey).where(sql`${t.deletedAt} is null`)]
)

// --------------------------------------------------------------------- sales

/** Receipt numbers, taken inside the sale's transaction: no gap, no duplicate. */
export const receiptCounters = sqliteTable('receipt_counters', {
  year: integer('year').primaryKey(),
  last: integer('last').notNull()
})

/** Append-only, like everything a sale records. A mistake is refunded. */
export const sales = sqliteTable(
  'sales',
  {
    id: id(),
    clientRef: text('client_ref').notNull(),
    number: text('number').notNull(),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'restrict' }),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    at: integer('at').notNull(),
    businessDate: text('business_date').notNull(),
    subtotal: integer('subtotal_millimes').notNull(),
    discount: integer('discount_millimes').notNull(),
    rewards: integer('rewards_millimes').notNull(),
    total: integer('total_millimes').notNull(),
    /** Rate and tax contained in the total, as they were on that day. */
    vatPercent: integer('vat_percent'),
    vat: integer('vat_millimes').notNull().default(0)
  },
  (t) => [
    uniqueIndex('sales_client_ref').on(t.clientRef),
    uniqueIndex('sales_number').on(t.number),
    index('sales_date_idx').on(t.businessDate),
    index('sales_customer_idx').on(t.customerId),
    check('sales_balance', sql`${t.total} >= 0 and ${t.total} = ${t.subtotal} - ${t.discount} - ${t.rewards}`)
  ]
)

/** Names and prices are copied: editing a perfume never rewrites a receipt. */
export const saleItems = sqliteTable(
  'sale_items',
  {
    id: id(),
    saleId: integer('sale_id').notNull().references(() => sales.id, { onDelete: 'restrict' }),
    variantId: integer('variant_id').notNull().references(() => productVariants.id, { onDelete: 'restrict' }),
    productId: integer('product_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
    productName: text('product_name').notNull(),
    volumeMilli: integer('volume_milli').notNull(),
    unitPrice: integer('unit_price_millimes').notNull(),
    quantity: integer('quantity').notNull(),
    gross: integer('gross_millimes').notNull(),
    discount: integer('discount_millimes').notNull(),
    net: integer('net_millimes').notNull(),
    vat: integer('vat_millimes').notNull().default(0),
    isReward: bool('is_reward').notNull(),
    /** Empty bottle taken with it, so that a return gives the same back. */
    bottleItemId: integer('bottle_item_id').references(() => stockItems.id, { onDelete: 'restrict' })
  },
  (t) => [
    index('sale_items_sale_idx').on(t.saleId),
    index('sale_items_product_idx').on(t.productId),
    check('sale_items_quantity', sql`${t.quantity} > 0`),
    check(
      'sale_items_balance',
      sql`${t.net} >= 0 and ${t.gross} = ${t.unitPrice} * ${t.quantity} and ${t.net} = ${t.gross} - ${t.discount}`
    )
  ]
)

export const saleRefunds = sqliteTable(
  'sale_refunds',
  {
    id: id(),
    clientRef: text('client_ref').notNull(),
    saleId: integer('sale_id').notNull().references(() => sales.id, { onDelete: 'restrict' }),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    at: integer('at').notNull(),
    businessDate: text('business_date').notNull(),
    reason: text('reason').notNull(),
    amount: integer('amount_millimes').notNull(),
    vat: integer('vat_millimes').notNull().default(0)
  },
  (t) => [
    uniqueIndex('sale_refunds_client_ref').on(t.clientRef),
    index('sale_refunds_date_idx').on(t.businessDate),
    index('sale_refunds_sale_idx').on(t.saleId),
    check('sale_refunds_amount', sql`${t.amount} >= 0`)
  ]
)

export const saleRefundLines = sqliteTable(
  'sale_refund_lines',
  {
    id: id(),
    refundId: integer('refund_id').notNull().references(() => saleRefunds.id, { onDelete: 'restrict' }),
    saleItemId: integer('sale_item_id').notNull().references(() => saleItems.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    amount: integer('amount_millimes').notNull(),
    vat: integer('vat_millimes').notNull().default(0),
    /** False: the bottle came back but cannot be sold again. */
    restocked: bool('restocked').notNull()
  },
  (t) => [
    index('sale_refund_lines_item_idx').on(t.saleItemId),
    check('sale_refund_lines_quantity', sql`${t.quantity} > 0 and ${t.amount} >= 0`)
  ]
)

/** Cash only for now. Another method, or a later payment, is one more row. */
export const payments = sqliteTable(
  'payments',
  {
    id: id(),
    saleId: integer('sale_id').notNull().references(() => sales.id, { onDelete: 'restrict' }),
    refundId: integer('refund_id').references(() => saleRefunds.id, { onDelete: 'restrict' }),
    method: text('method').$type<'cash'>().notNull(),
    direction: text('direction').$type<'in' | 'out'>().notNull(),
    amount: integer('amount_millimes').notNull(),
    /** Cash handed over, before giving change. */
    received: integer('received_millimes').notNull(),
    /** Null when the drawer was not open. */
    sessionId: integer('session_id').references(() => cashSessions.id, { onDelete: 'restrict' }),
    at: integer('at').notNull(),
    businessDate: text('business_date').notNull(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' })
  },
  (t) => [
    index('payments_sale_idx').on(t.saleId),
    index('payments_date_idx').on(t.businessDate),
    index('payments_session_idx').on(t.sessionId),
    check('payments_method', sql`${t.method} in ('cash')`),
    check('payments_amount', sql`${t.amount} > 0 and ${t.received} >= ${t.amount}`),
    check('payments_direction', sql`(${t.direction} = 'out') = (${t.refundId} is not null)`)
  ]
)

// ------------------------------------------------------------------- finance

/** One day of the cash drawer: amount at opening, count at closing. */
export const cashSessions = sqliteTable(
  'cash_sessions',
  {
    id: id(),
    clientRef: text('client_ref').notNull(),
    isOpen: bool('is_open').notNull(),
    businessDate: text('business_date').notNull(),
    openedAt: integer('opened_at').notNull(),
    openedBy: integer('opened_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
    opening: integer('opening_millimes').notNull(),
    /** What should have been there, from the previous closing. Null the first time. */
    openingExpected: integer('opening_expected_millimes'),
    closedAt: integer('closed_at'),
    closedBy: integer('closed_by').references(() => users.id, { onDelete: 'restrict' }),
    expected: integer('expected_millimes'),
    counted: integer('counted_millimes'),
    /** Kept in the drawer for the next opening; the rest was taken out. */
    left: integer('left_millimes'),
    note: text('note').notNull()
  },
  (t) => [
    uniqueIndex('cash_sessions_client_ref').on(t.clientRef),
    uniqueIndex('cash_sessions_single_open').on(t.isOpen).where(sql`is_open = 1`),
    index('cash_sessions_date_idx').on(t.businessDate),
    check('cash_sessions_opening', sql`${t.opening} >= 0`),
    check(
      'cash_sessions_closed',
      sql`case when ${t.isOpen} = 1 then ${t.closedAt} is null and ${t.counted} is null and ${t.expected} is null and ${t.left} is null else ${t.closedAt} is not null and ${t.closedBy} is not null and ${t.expected} is not null and ${t.counted} >= 0 and ${t.left} between 0 and ${t.counted} end`
    )
  ]
)

export const expenseCategories = sqliteTable(
  'expense_categories',
  { id: id(), name: text('name').notNull(), nameKey: text('name_key').notNull() },
  (t) => [uniqueIndex('expense_categories_name_key').on(t.nameKey)]
)

/** Append-only. Cancelling adds the opposite amount, at the same date. */
export const expenses = sqliteTable(
  'expenses',
  {
    id: id(),
    clientRef: text('client_ref'),
    categoryId: integer('category_id').notNull().references(() => expenseCategories.id, { onDelete: 'restrict' }),
    amount: integer('amount_millimes').notNull(),
    description: text('description').notNull(),
    businessDate: text('business_date').notNull(),
    at: integer('at').notNull(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    cancelsId: integer('cancels_id').references((): AnySQLiteColumn => expenses.id, { onDelete: 'restrict' })
  },
  (t) => [
    uniqueIndex('expenses_client_ref').on(t.clientRef),
    uniqueIndex('expenses_cancels').on(t.cancelsId),
    index('expenses_date_idx').on(t.businessDate),
    check('expenses_sign', sql`${t.amount} <> 0 and (${t.amount} < 0) = (${t.cancelsId} is not null)`)
  ]
)

/** Append-only. Cash in (+) or out (-) of the drawer, sales and refunds apart. */
export const cashMovements = sqliteTable(
  'cash_movements',
  {
    id: id(),
    clientRef: text('client_ref'),
    sessionId: integer('session_id').notNull().references(() => cashSessions.id, { onDelete: 'restrict' }),
    amount: integer('amount_millimes').notNull(),
    reason: text('reason').notNull(),
    expenseId: integer('expense_id').references(() => expenses.id, { onDelete: 'restrict' }),
    at: integer('at').notNull(),
    businessDate: text('business_date').notNull(),
    userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'restrict' })
  },
  (t) => [
    uniqueIndex('cash_movements_client_ref').on(t.clientRef),
    index('cash_movements_session_idx').on(t.sessionId),
    index('cash_movements_date_idx').on(t.businessDate),
    check('cash_movements_not_zero', sql`${t.amount} <> 0`)
  ]
)

// ------------------------------------------------------------------- loyalty

export const loyaltyRules = sqliteTable(
  'loyalty_rules',
  {
    id: id(),
    name: text('name').notNull(),
    requiredCount: integer('required_count').notNull(),
    distinctPerfumes: bool('distinct_perfumes').notNull(),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'restrict' }),
    minVolumeMilli: integer('min_volume_milli'),
    countsDiscounted: bool('counts_discounted').notNull(),
    validityDays: integer('validity_days'),
    rewardLimit: text('reward_limit').$type<LoyaltyRuleInput['rewardLimit']>().notNull(),
    rewardMaxVolumeMilli: integer('reward_max_volume_milli'),
    rewardMaxPriceMillimes: integer('reward_max_price_millimes'),
    /** The free bottle must itself be one that counts under the rule. */
    rewardInSelection: bool('reward_in_selection').notNull().default(false),
    /** False: a bottle this rule counts is not counted by the others. */
    stacks: bool('stacks').notNull().default(true),
    isActive: bool('is_active').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (t) => [
    check('loyalty_rules_count', sql`${t.requiredCount} > 0`),
    check('loyalty_rules_decided', sql`${t.isActive} = 0 or ${t.rewardLimit} <> 'undecided'`)
  ]
)

/** The only perfumes that count under a rule. No row: all of them. */
export const loyaltyRuleProducts = sqliteTable(
  'loyalty_rule_products',
  {
    ruleId: integer('rule_id').notNull().references(() => loyaltyRules.id, { onDelete: 'restrict' }),
    productId: integer('product_id').notNull().references(() => products.id, { onDelete: 'restrict' })
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.productId] })]
)

/** The only bottle volumes that count under a rule. No row: all of them. */
export const loyaltyRuleVolumes = sqliteTable(
  'loyalty_rule_volumes',
  {
    ruleId: integer('rule_id').notNull().references(() => loyaltyRules.id, { onDelete: 'restrict' }),
    volumeMilli: integer('volume_milli').notNull()
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.volumeMilli] })]
)

/** One free bottle given. */
export const loyaltyRedemptions = sqliteTable(
  'loyalty_redemptions',
  {
    id: id(),
    ruleId: integer('rule_id').notNull().references(() => loyaltyRules.id, { onDelete: 'restrict' }),
    customerId: integer('customer_id').notNull().references(() => customers.id, { onDelete: 'restrict' }),
    saleItemId: integer('sale_item_id').notNull().references(() => saleItems.id, { onDelete: 'restrict' }),
    at: integer('at').notNull(),
    cancelledAt: integer('cancelled_at')
  },
  (t) => [index('loyalty_redemptions_customer_idx').on(t.customerId), index('loyalty_redemptions_item_idx').on(t.saleItemId)]
)

/**
 * One eligible bottle bought, for one rule. `redemptionId` holds the free bottle
 * it served for: a stamp has room for one, so it can never pay for two.
 */
export const loyaltyStamps = sqliteTable(
  'loyalty_stamps',
  {
    id: id(),
    ruleId: integer('rule_id').notNull().references(() => loyaltyRules.id, { onDelete: 'restrict' }),
    customerId: integer('customer_id').notNull().references(() => customers.id, { onDelete: 'restrict' }),
    saleItemId: integer('sale_item_id').notNull().references(() => saleItems.id, { onDelete: 'restrict' }),
    productId: integer('product_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
    earnedAt: integer('earned_at').notNull(),
    cancelledAt: integer('cancelled_at'),
    redemptionId: integer('redemption_id').references(() => loyaltyRedemptions.id, { onDelete: 'restrict' })
  },
  (t) => [
    index('loyalty_stamps_open_idx').on(t.customerId, t.ruleId).where(sql`cancelled_at is null and redemption_id is null`),
    index('loyalty_stamps_item_idx').on(t.saleItemId),
    index('loyalty_stamps_redemption_idx').on(t.redemptionId)
  ]
)

// ------------------------------------------------------------------- backups

/** One backup file written, or one that could not be. Kept through a restoration. */
export const backups = sqliteTable(
  'backups',
  {
    id: id(),
    at: integer('at').notNull(),
    kind: text('kind').$type<BackupKind>().notNull(),
    folder: text('folder').notNull(),
    fileName: text('file_name').notNull(),
    sizeBytes: integer('size_bytes'),
    /** Why it failed. Null: written and read again without a difference. */
    error: text('error'),
    /** A name, not a reference: accounts may differ in a restored database. */
    byName: text('by_name').notNull(),
    /** Set when the application deleted an old automatic backup. */
    removedAt: integer('removed_at')
  },
  (t) => [
    index('backups_at_idx').on(t.at),
    check('backups_kind', sql`${t.kind} in ('manual', 'auto', 'restore', 'migration', 'update')`)
  ]
)
