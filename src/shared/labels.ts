import type { StockKind, StockStatus } from './types'

/** Words used by both the screens and the exported files. */
export const KIND_LABELS: Record<StockKind, string> = {
  perfume: 'Parfum', concentrate: 'Concentré', alcohol: 'Alcool', ingredient: 'Autre ingrédient', bottle: 'Flacon', packaging: 'Emballage'
}
export const STOCK_STATUS_LABELS: Record<StockStatus, string> = { ok: 'En stock', low: 'Stock faible', out: 'Épuisé' }
