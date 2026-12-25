import type { CurrencyCode } from '@shared/money'
import type { Unit } from '@shared/quantity'

/** A report as data. Excel and PDF are two ways of writing the same one. */
export type Cell =
  | { kind: 'text'; value: string }
  | { kind: 'money'; value: number | null }
  | { kind: 'number'; value: number | null }
  | { kind: 'percent'; value: number | null }
  | { kind: 'quantity'; value: number; unit: Unit }
  | { kind: 'date'; value: string }

export interface Section {
  title: string
  note?: string
  /** `width` is in characters. */
  columns: { label: string; width: number; numeric?: boolean }[]
  rows: Cell[][]
  /** Bold last line. */
  total?: Cell[]
  empty: string
}

export interface ReportDocument {
  boutique: string
  title: string
  subtitle: string
  footer: string
  currency: CurrencyCode
  sections: Section[]
}

export const text = (value: string): Cell => ({ kind: 'text', value })
export const money = (value: number | null): Cell => ({ kind: 'money', value })
export const number = (value: number | null): Cell => ({ kind: 'number', value })
export const percent = (value: number | null): Cell => ({ kind: 'percent', value })
export const quantity = (value: number, unit: Unit): Cell => ({ kind: 'quantity', value, unit })
export const date = (value: string): Cell => ({ kind: 'date', value })
