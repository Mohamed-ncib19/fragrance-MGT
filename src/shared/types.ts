import type { FeatureKey } from './features'
import type { BucketUnit, Period } from './period'
import type { PermissionKey } from './permissions'
import type { PricedLine, Pricing } from './pricing'
import type { Unit } from './quantity'
import type { JOURNAL_KINDS, LoyaltyRuleInput, MOVEMENT_TYPES, PermissionOverride, SalesRules, Settings, SetupDraft } from './schemas'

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
  /** False until the guide has been finished or skipped once. */
  guideSeen: boolean
  permissions: PermissionKey[]
  /** What the boutique uses. */
  features: FeatureKey[]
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

export type UpdateStatus =
  /** Started from the sources: only an installed copy can update itself. */
  | 'unsupported'
  | 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'installing'

export interface AvailableUpdate {
  version: string
  /** Moment of publication, when known. */
  publishedAt: number | null
  /** Plain text written for the boutique. */
  notes: string
}

export interface UpdateState {
  currentVersion: string
  status: UpdateStatus
  available: AvailableUpdate | null
  /** While downloading. */
  percent: number | null
  /** Last time the service answered. */
  checkedAt: number | null
  /** Why the last attempt failed. */
  problem: string | null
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
  /** Declared by the owner. Null when it is not, or when the reader may not see it. */
  costMillimes: number | null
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
  /** Paid for and not returned. Offered bottles are not bought. */
  bottles: number
  lastSaleDate: string | null
  /** Free bottles that can be claimed now. */
  rewards: number
  loyalty: LoyaltyProgress[]
}

export interface LoyaltyProgress {
  ruleId: number
  ruleName: string
  required: number
  distinct: boolean
  progress: number
  /** Bottles that do not move the count: their perfume is already in it. */
  repeats: number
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
  rewardHistory: LoyaltyEvent[]
  sales: SaleSummary[]
}

export interface LoyaltyRule extends Omit<LoyaltyRuleInput, 'id'> {
  id: number
  categoryName: string | null
  /** Names of `productIds`, for those who may not open the perfumes. */
  productNames: string[] | null
}

/** What a rule can be limited to. */
export interface LoyaltyChoices {
  categories: { id: number; name: string }[]
  perfumes: { id: number; name: string; eligible: boolean }[]
  volumes: number[]
}

/** With what the shop sells today, so a rule nobody can reach is noticed. */
export interface ListedRule extends LoyaltyRule {
  perfumesForSale: number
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

/** What was sold, in the order of the cart. */
export interface SoldBottle {
  productName: string
  imageId: number | null
  volumeMilli: number
  quantity: number
  isReward: boolean
}

export interface SaleSummary {
  id: number
  number: string
  at: number
  businessDate: string
  /** Null as well once the customer is deleted: only their name is left. */
  customerId: number | null
  customerName: string | null
  userName: string
  bottles: number
  totalMillimes: number
  /** Taken off by hand, free bottles aside. */
  discount: number
  refundedMillimes: number
  status: SaleStatus
  perfumes: SoldBottle[]
}

export interface SalePage {
  entries: SaleSummary[]
  /** Sales of each day shown, under the same search: a day may go on over the next page. */
  days: Record<string, number>
  nextBeforeId: number | null
}

export interface SaleItem extends PricedLine {
  id: number
  productId: number
  productName: string
  imageId: number | null
  volumeMilli: number
  unitPrice: number
  quantity: number
  returned: number
  isReward: boolean
  /** False once the perfume is deleted: what comes back is then a loss. */
  canRestock: boolean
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

export interface SaleDetail extends Omit<SaleSummary, 'perfumes'> {
  subtotal: number
  rewards: number
  /** Tax contained in the total, at the rate of that day. */
  vatPercent: number | null
  vat: number
  receivedMillimes: number
  items: SaleItem[]
  refunds: SaleRefund[]
  /** Why nothing can be returned any more, or null. */
  refundBlocked: string | null
}

// ------------------------------------------------------------------- finance

/** What went through the drawer while it was open. All amounts positive. */
export interface CashFlows {
  sales: number
  refunds: number
  entries: number
  withdrawals: number
  expenses: number
}

export interface CashState {
  open: {
    id: number
    businessDate: string
    openedAt: number
    openedByName: string
    openingMillimes: number
    /** Null for whoever may not see finances: they count without a hint. */
    flows: CashFlows | null
    expectedMillimes: number | null
  } | null
  /** What the drawer should hold when opening it. Null the first time. */
  expectedOpening: number | null
}

export interface CashSession {
  id: number
  businessDate: string
  openedAt: number
  openedByName: string
  openingMillimes: number
  openingDifference: number | null
  closedAt: number | null
  closedByName: string | null
  flows: CashFlows
  expectedMillimes: number
  countedMillimes: number | null
  /** Counted minus expected: negative when money is missing. */
  differenceMillimes: number | null
  leftMillimes: number | null
  note: string
}

export interface CashSessionPage {
  entries: CashSession[]
  nextBeforeId: number | null
}

export interface Expense {
  id: number
  businessDate: string
  category: string
  description: string
  amountMillimes: number
  userName: string
  fromDrawer: boolean
  isCancelled: boolean
}

export interface ExpenseList {
  period: Period
  /** Cancelled ones are listed but not counted. */
  totalMillimes: number
  entries: Expense[]
  categories: string[]
}

export interface FinanceFigures {
  saleCount: number
  /** Sold minus returned. */
  bottles: number
  /** Totals of the sales, as paid. */
  salesMillimes: number
  refundsMillimes: number
  /** Sales minus refunds, tax included. */
  revenueMillimes: number
  vatMillimes: number
  /** Revenue without tax: what profits are worked out from. */
  netRevenueMillimes: number
  /** Bottles sold without a declared cost. Above zero, no profit can be given. */
  uncostedBottles: number
  costMillimes: number | null
  grossProfitMillimes: number | null
  expensesMillimes: number
  netProfitMillimes: number | null
  /** Already taken off the sales: given for information. */
  discountsMillimes: number
  rewardsMillimes: number
}

export interface FinanceBucket {
  key: string
  saleCount: number
  netRevenueMillimes: number
  costMillimes: number | null
  expensesMillimes: number
  netProfitMillimes: number | null
}

export interface FinanceSummary {
  period: Period
  unit: 'day' | 'month'
  current: FinanceFigures
  previous: FinanceFigures
  buckets: FinanceBucket[]
  expensesByCategory: { category: string; amountMillimes: number }[]
  purchases: { totalMillimes: number; /** Lines received without a price. */ unpriced: number }
  cash: CashFlows & { differencesMillimes: number }
}

export type JournalKind = (typeof JOURNAL_KINDS)[number]

export interface JournalEntry {
  kind: JournalKind
  at: number
  businessDate: string
  label: string
  /** Positive when money comes in. */
  amountMillimes: number
  saleId: number | null
}

export interface JournalPage {
  entries: JournalEntry[]
  hasMore: boolean
}

// ------------------------------------------------------------------- reports

export interface TrendPoint {
  /** "2026-12-24", "2026-12" or an hour, "09". */
  key: string
  revenueMillimes: number
  saleCount: number
  /** Same position in the previous period. Null when it has none. */
  previousMillimes: number | null
}

export interface SalesFigures {
  revenueMillimes: number
  saleCount: number
  bottles: number
}

export interface ProductFigures {
  productId: number
  name: string
  code: string
  imageId: number | null
  isActive: boolean
  bottles: number
  revenueMillimes: number
  /** Null when a cost is missing, or hidden from the reader. */
  profitMillimes: number | null
}

export interface CustomerFigures {
  /** Null once the customer is deleted. */
  customerId: number | null
  fullName: string
  saleCount: number
  bottles: number
  spentMillimes: number
}

export interface StockUsage {
  itemId: number
  name: string
  kind: StockKind
  unit: Unit
  soldMilli: number
  usedMilli: number
  lostMilli: number
  onHandMilli: number
  status: StockStatus
  /** At the pace of the period. Null when nothing was used. */
  daysLeft: number | null
}

export interface Report {
  period: Period
  unit: BucketUnit
  sales: SalesFigures
  previousSales: SalesFigures
  hasVat: boolean
  trend: TrendPoint[]
  bySize: { volumeMilli: number; bottles: number; revenueMillimes: number }[]
  products: ProductFigures[]
  seesProfits: boolean
  customers: {
    active: number
    /** First purchase ever during the period. */
    added: number
    /** Customers of the previous period, and those of them who came back. */
    previousActive: number
    retained: number
    anonymousSales: number
    ranking: CustomerFigures[]
    /** Null when the boutique keeps no customers. */
  } | null
  stock: StockUsage[]
}

export interface Dashboard {
  period: Period
  unit: BucketUnit
  /** Amounts are null without the right to see them. */
  today: { saleCount: number; revenueMillimes: number | null; previousMillimes: number | null }
  sales: { saleCount: number; previousCount: number; revenueMillimes: number | null; previousMillimes: number | null }
  trend: TrendPoint[] | null
  top: Pick<ProductFigures, 'productId' | 'name' | 'imageId' | 'bottles'>[]
  customers: { total: number; added: number } | null
  stock: { watched: number; items: Pick<StockItem, 'id' | 'name' | 'kind' | 'unit' | 'quantityMilli' | 'status'>[] } | null
  recent: SaleSummary[] | null
  /** Null when everything has a cost, or without the right to know. */
  uncostedPerfumes: number | null
}

export interface ExportedFile {
  name: string
}

// ------------------------------------------------------------------- backups

/** `restore`: before a restoration. `migration`: before the database changes version. `update`: before the application does. */
export type BackupKind = 'manual' | 'auto' | 'restore' | 'migration' | 'update'

export interface BackupEntry {
  id: number
  at: number
  kind: BackupKind
  folder: string
  fileName: string
  sizeBytes: number | null
  error: string | null
  byName: string
  /** False when the file was moved, deleted, or its disk is not connected. */
  isAvailable: boolean
}

export interface BackupState {
  autoBackup: 'off' | 'daily' | 'weekly'
  /** Always used, on this computer. */
  localFolder: string
  /** Chosen by the boutique, ideally on another disk. */
  folder: string | null
  /** Where a copy goes by WhatsApp: digits, country first. Empty: not set. */
  whatsappPhone: string
  isFolderAvailable: boolean
  /** False when it shares the disk of the data: both would be lost together. */
  isFolderOutside: boolean
  /** Last one that can be used, wherever it is. */
  lastSuccessAt: number | null
  /** Last one written to another disk, or to a folder copied online. */
  lastOutsideAt: number | null
  entries: BackupEntry[]
}

/** What a chosen backup holds, read from its content and not from its name. */
export interface BackupPreview {
  /** Names the prepared copy; the window never handles a path. */
  token: string
  fileName: string
  createdAt: number
  boutique: string
  products: number
  customers: number
  sales: number
  lastSaleAt: number | null
  /** Sales of this computer that the backup does not hold. Null: no data here. */
  missingSales: number | null
  /** Pictures live beside the database: copies made before an update have none. */
  hasImages: boolean
}
