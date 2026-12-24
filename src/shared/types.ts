import type { PermissionKey } from './permissions'
import type { PricedLine, Pricing } from './pricing'
import type { Unit } from './quantity'
import type { LoyaltyRuleInput, MOVEMENT_TYPES, PermissionOverride, SalesRules, Settings, SetupDraft } from './schemas'

export type StartupStatus =
  | 'fresh'
  | 'setup_in_progress'
  | 'ready'
  | 'database_missing'
  | 'database_corrupt'
  | 'database_too_new'
  | 'migration_failed'

export interface AppState {
  status: StartupStatus
  version: string
  /** Folder holding the data, shown on recovery screens. */
  dataFolder: string
  boutique: { name: string; logo: string | null } | null
  draft: (SetupDraft & { logo: string | null }) | null
}

export interface SessionUser {
  id: number
  fullName: string
  username: string
  roleName: string
  isOwner: boolean
  mustChangePassword: boolean
  permissions: PermissionKey[]
}

export interface UserSummary {
  id: number
  fullName: string
  username: string
  roleId: number
  roleName: string
  isOwner: boolean
  isActive: boolean
  mustChangePassword: boolean
  isLocked: boolean
  lastLoginAt: number | null
  createdAt: number
  overrides: PermissionOverride[]
  permissions: PermissionKey[]
  /** False when the signed-in user has fewer rights than this account. */
  canEdit: boolean
}

export interface RoleSummary {
  id: number
  name: string
  description: string
  isSystem: boolean
  grantsAll: boolean
  permissions: PermissionKey[]
  userCount: number
  canEdit: boolean
}

export interface AuditEntry {
  id: number
  at: number
  action: string
  actorId: number | null
  actorName: string
  entityType: string | null
  entityId: number | null
  entityLabel: string | null
  before: unknown
  after: unknown
}

export interface AuditPage {
  entries: AuditEntry[]
  /** Pass as `beforeId` to read the next page; null at the end. */
  nextBeforeId: number | null
}

export interface LogoFile {
  id: number
  dataUrl: string
}

export interface AppInfo {
  name: string
  version: string
  dataFolder: string
  schemaVersion: number
}

export type SettingsView = Settings & { logo: string | null }

// ------------------------------------------------------------------ boutique

export interface BottleSize {
  id: number
  volumeMilli: number
  deductBottle: boolean
  isActive: boolean
  /** Used by a perfume: it can be withdrawn from sale, not removed. */
  isUsed: boolean
}

export type StockStatus = 'ok' | 'low' | 'out'

export interface ProductPrice {
  variantId: number
  sizeId: number
  volumeMilli: number
  priceMillimes: number
  /** Bottles of this size that the current stock allows. */
  available: number
}

export interface ProductSummary {
  id: number
  code: string
  name: string
  brand: string
  category: string
  description: string
  imageId: number | null
  isActive: boolean
  loyaltyEligible: boolean
  stockMilli: number
  thresholdMilli: number | null
  status: StockStatus
  /** Sizes on sale only. */
  prices: ProductPrice[]
}

export type StockKind = 'perfume' | 'concentrate' | 'alcohol' | 'ingredient' | 'bottle' | 'packaging'

export interface StockItem {
  id: number
  kind: StockKind
  name: string
  unit: Unit
  quantityMilli: number
  thresholdMilli: number | null
  status: StockStatus
  productId: number | null
  isActive: boolean
}

export type MovementType = (typeof MOVEMENT_TYPES)[number]

export interface Movement {
  id: number
  at: number
  businessDate: string
  itemId: number
  itemName: string
  unit: Unit
  type: MovementType
  quantityMilli: number
  reason: string
  userName: string
  /** Supplier, receipt number or perfume prepared. */
  source: string | null
  /** Null as well when the reader may not see costs. */
  costMillimes: number | null
}

export interface MovementPage {
  entries: Movement[]
  nextBeforeId: number | null
}

export interface Supplier {
  id: number
  name: string
  phone: string
  notes: string
}

export interface CustomerSummary {
  id: number
  fullName: string
  phone: string
  email: string
  notes: string
  isActive: boolean
  createdAt: number
  /** Paid minus refunded. */
  spentMillimes: number
  saleCount: number
  lastSaleDate: string | null
  /** Free bottles that can be claimed now. */
  rewards: number
}

export interface LoyaltyProgress {
  ruleId: number
  ruleName: string
  required: number
  distinct: boolean
  progress: number
  available: number
}

export interface LoyaltyEvent {
  at: number
  kind: 'reward' | 'reward_cancelled'
  ruleName: string
  perfume: string
  volumeMilli: number
  saleId: number
  saleNumber: string
}

export interface CustomerDetail extends CustomerSummary {
  favorites: { productId: number; name: string; bottles: number }[]
  loyalty: LoyaltyProgress[]
  rewardHistory: LoyaltyEvent[]
  sales: SaleSummary[]
}

export interface LoyaltyRule extends Omit<LoyaltyRuleInput, 'id'> {
  id: number
  categoryName: string | null
}

export interface LoyaltyMember {
  customerId: number
  fullName: string
  phone: string
  progress: LoyaltyProgress[]
}

export interface Catalog {
  products: Pick<ProductSummary, 'id' | 'code' | 'name' | 'brand' | 'category' | 'imageId' | 'stockMilli' | 'prices'>[]
  /** What this person may do, so the screen offers nothing it would refuse. */
  discounts: { maxPercent: number; scope: SalesRules['discountScope'] }
}

export interface QuoteLine extends PricedLine {
  variantId: number
  productName: string
  volumeMilli: number
  unitPrice: number
  /** Rule under which one bottle of this line may be given for free. */
  rewardRuleId: number | null
}

export interface Quote extends Omit<Pricing, 'lines'> {
  lines: QuoteLine[]
  loyalty: LoyaltyProgress[]
  /** What prevents the sale from being recorded, in the order of the cart. */
  problems: string[]
}

export type SaleStatus = 'completed' | 'partially_refunded' | 'refunded'

export interface SaleSummary {
  id: number
  number: string
  at: number
  businessDate: string
  customerId: number | null
  customerName: string | null
  userName: string
  bottles: number
  totalMillimes: number
  refundedMillimes: number
  status: SaleStatus
}

export interface SalePage {
  entries: SaleSummary[]
  nextBeforeId: number | null
}

export interface SaleItem extends PricedLine {
  id: number
  productId: number
  productName: string
  volumeMilli: number
  unitPrice: number
  quantity: number
  returned: number
  isReward: boolean
  /** Bottles of this line that already served to obtain a free one. */
  usedForReward: number
}

export interface SaleRefund {
  id: number
  at: number
  userName: string
  reason: string
  amountMillimes: number
}

export interface SaleDetail extends SaleSummary {
  subtotal: number
  discount: number
  rewards: number
  receivedMillimes: number
  items: SaleItem[]
  refunds: SaleRefund[]
  /** Why nothing can be returned any more, or null. */
  refundBlocked: string | null
}
