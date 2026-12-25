import fs from 'node:fs'
import path from 'node:path'
import { and, gte, lte } from 'drizzle-orm'
import { businessDate, formatDate, formatDateTime } from '@shared/dates'
import type { ParsedInputOf } from '@shared/ipc/contract'
import { KIND_LABELS, STOCK_STATUS_LABELS } from '@shared/labels'
import { resolvePeriod, type Period } from '@shared/period'
import { formatQuantity } from '@shared/quantity'
import { AppError } from '@shared/result'
import type { ExportedFile, FinanceFigures } from '@shared/types'
import type { Desktop } from '../app/application'
import type { Queryable } from '../db/connection'
import { cashSessions } from '../db/schema'
import { date, money, number, percent, quantity, text, type Cell, type ReportDocument, type Section } from '../documents/document'
import { toHtml } from '../documents/html'
import { toXlsx } from '../documents/xlsx'
import { requirePermission, type Actor } from './actor'
import { recordAudit } from './audit'
import type { ServiceContext } from './context'
import { readExpenses, readFinance } from './finance'
import { readReport } from './reports'
import { readSettings } from './settings'

const evolution = (now: number | null, before: number | null): Cell => percent(now === null || !before ? null : (now - before) / Math.abs(before))
const localDate = (day: string): Date => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d)
}
const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n > 1 ? many : one}`
const amountColumns = (labels: string[]) => labels.map((label) => ({ label, width: 18, numeric: true }))

function financeSections(q: Queryable, period: Period): Section[] {
  const finance = readFinance(q, period)
  const { current, previous } = finance
  const line = (label: string, key: keyof FinanceFigures): Cell[] => [
    text(label), money(current[key]), money(previous[key]), evolution(current[key], previous[key])
  ]
  const hasVat = current.vatMillimes !== 0 || previous.vatMillimes !== 0
  const expenses = readExpenses(q, period).filter((e) => !e.isCancelled)
  const sessions = q
    .select()
    .from(cashSessions)
    .where(and(gte(cashSessions.businessDate, period.from), lte(cashSessions.businessDate, period.to)))
    .orderBy(cashSessions.id)
    .all()
    .filter((s) => !s.isOpen)
  return [
    {
      title: 'Résultat', empty: '',
      note: current.uncostedBottles > 0
        ? `Bénéfice non calculé : coût inconnu pour ${count(current.uncostedBottles, 'flacon vendu', 'flacons vendus')}.`
        : 'Bénéfice = ventes, moins le coût des parfums vendus, moins les dépenses.',
      columns: [{ label: 'Ligne', width: 38 }, ...amountColumns(['Période', 'Période précédente', 'Évolution'])],
      rows: [
        line('Ventes encaissées', 'salesMillimes'), line('Remboursements', 'refundsMillimes'), line("Chiffre d'affaires", 'revenueMillimes'),
        ...(hasVat ? [line('TVA comprise', 'vatMillimes'), line("Chiffre d'affaires hors TVA", 'netRevenueMillimes')] : []),
        line('Coût des parfums vendus', 'costMillimes'), line('Marge', 'grossProfitMillimes'), line('Dépenses', 'expensesMillimes')
      ],
      total: line('Bénéfice net', 'netProfitMillimes')
    },
    {
      title: finance.unit === 'day' ? 'Finances par jour' : 'Finances par mois', empty: 'Aucune opération.',
      columns: [
        { label: finance.unit === 'day' ? 'Jour' : 'Mois', width: 14 }, { label: 'Ventes', width: 10, numeric: true },
        ...amountColumns([hasVat ? "Chiffre d'affaires hors TVA" : "Chiffre d'affaires", 'Coût des parfums', 'Dépenses', 'Bénéfice net'])
      ],
      rows: finance.buckets
        .filter((b) => b.saleCount > 0 || b.netRevenueMillimes !== 0 || b.expensesMillimes !== 0)
        .map((b) => [
          finance.unit === 'day' ? date(b.key) : text(b.key.split('-').reverse().join('/')), number(b.saleCount), money(b.netRevenueMillimes),
          money(b.costMillimes), money(b.expensesMillimes), money(b.netProfitMillimes)
        ])
    },
    {
      title: 'Dépenses', empty: 'Aucune dépense sur cette période.',
      columns: [{ label: 'Date', width: 14 }, { label: 'Catégorie', width: 24 }, { label: 'Description', width: 40 }, ...amountColumns(['Montant'])],
      rows: expenses.map((e) => [date(e.businessDate), text(e.category), text(e.description), money(e.amountMillimes)]),
      total: [text('Total'), text(''), text(''), money(current.expensesMillimes)]
    },
    {
      title: 'Caisse', empty: 'Aucune caisse fermée sur cette période.', note: 'Écart = montant compté, moins montant attendu.',
      columns: [{ label: 'Jour', width: 14 }, ...amountColumns(['Ouverture', 'Attendu', 'Compté', 'Écart', 'Laissé'])],
      rows: sessions.map((s) => [date(s.businessDate), money(s.opening), money(s.expected), money(s.counted), money(s.counted! - s.expected!), money(s.left)])
    }
  ]
}

export function buildReport(q: Queryable, actor: Actor, period: Period, now: Date): ReportDocument {
  const report = readReport(q, actor, period)
  const { name, currency, dateFormat } = readSettings(q)
  const day = (value: string): string => formatDate(localDate(value), dateFormat)
  const { sales, previousSales, customers } = report
  const basket = (f: typeof sales): number | null => (f.saleCount > 0 ? Math.round(f.revenueMillimes / f.saleCount) : null)
  const unitLabel = { hour: 'Heure', day: 'Jour', month: 'Mois' }[report.unit]
  const bucket = (key: string): Cell =>
    report.unit === 'day' ? date(key) : text(report.unit === 'hour' ? `${key} h` : key.split('-').reverse().join('/'))
  return {
    boutique: name, currency, title: "Rapport d'activité",
    subtitle: period.from === period.to ? `le ${day(period.from)}` : `du ${day(period.from)} au ${day(period.to)}`,
    footer: `Créé le ${formatDateTime(now, dateFormat)} par ${actor.fullName}`,
    sections: [
      {
        title: 'Ventes', empty: '', ...(report.hasVat && { note: 'Montants TVA comprise.' }),
        columns: [{ label: 'Indicateur', width: 30 }, ...amountColumns(['Période', 'Période précédente', 'Évolution'])],
        rows: [
          [text("Chiffre d'affaires"), money(sales.revenueMillimes), money(previousSales.revenueMillimes), evolution(sales.revenueMillimes, previousSales.revenueMillimes)],
          [text('Nombre de ventes'), number(sales.saleCount), number(previousSales.saleCount), evolution(sales.saleCount, previousSales.saleCount)],
          [text('Flacons vendus'), number(sales.bottles), number(previousSales.bottles), evolution(sales.bottles, previousSales.bottles)],
          [text('Vente moyenne'), money(basket(sales)), money(basket(previousSales)), evolution(basket(sales), basket(previousSales))]
        ]
      },
      {
        title: `Ventes par ${unitLabel.toLowerCase()}`, empty: 'Aucune vente sur cette période.',
        columns: [{ label: unitLabel, width: 14 }, { label: 'Ventes', width: 10, numeric: true }, ...amountColumns(["Chiffre d'affaires"])],
        rows: report.trend.filter((p) => p.saleCount > 0 || p.revenueMillimes !== 0).map((p) => [bucket(p.key), number(p.saleCount), money(p.revenueMillimes)])
      },
      ...(report.seesProfits ? financeSections(q, period) : []),
      {
        title: 'Parfums', empty: 'Aucun parfum.', ...(report.seesProfits && { note: 'Marge vide : un coût reste à indiquer.' }),
        columns: [
          { label: 'Parfum', width: 32 }, { label: 'Code', width: 12 }, { label: 'Flacons', width: 10, numeric: true },
          ...amountColumns(["Chiffre d'affaires", ...(report.seesProfits ? ['Marge'] : [])])
        ],
        rows: report.products.map((p) => [
          text(p.name), text(p.code), number(p.bottles), money(p.revenueMillimes), ...(report.seesProfits ? [money(p.profitMillimes)] : [])
        ])
      },
      {
        title: 'Volumes', empty: 'Aucune vente sur cette période.',
        columns: [{ label: 'Volume', width: 14 }, { label: 'Flacons', width: 10, numeric: true }, ...amountColumns(["Chiffre d'affaires"])],
        rows: report.bySize.map((s) => [text(formatQuantity(s.volumeMilli, 'ml')), number(s.bottles), money(s.revenueMillimes)])
      },
      {
        title: 'Clients', empty: 'Aucun client associé à une vente.',
        note: `${count(customers.active, 'client')} sur la période, dont ${count(customers.added, 'nouveau', 'nouveaux')}. ${count(customers.anonymousSales, 'vente sans client', 'ventes sans client')}.`,
        columns: [
          { label: 'Client', width: 32 }, { label: 'Achats', width: 10, numeric: true }, { label: 'Flacons', width: 10, numeric: true },
          ...amountColumns(['Total'])
        ],
        rows: customers.ranking.map((c) => [text(c.fullName), number(c.saleCount), number(c.bottles), money(c.spentMillimes)])
      },
      {
        title: 'Stock', empty: 'Aucun article.', note: 'Autonomie : jours de stock restants, au rythme de la période.',
        columns: [
          { label: 'Article', width: 32 }, { label: 'Type', width: 18 },
          ...['Vendu', 'Utilisé', 'Perdu', 'Reste'].map((label) => ({ label, width: 13, numeric: true })),
          { label: 'Statut', width: 14 }, { label: 'Autonomie (jours)', width: 18, numeric: true }
        ],
        rows: report.stock.map((s) => [
          text(s.name), text(KIND_LABELS[s.kind]), quantity(s.soldMilli, s.unit), quantity(s.usedMilli, s.unit), quantity(s.lostMilli, s.unit),
          quantity(s.onHandMilli, s.unit), text(STOCK_STATUS_LABELS[s.status]), number(s.daysLeft)
        ])
      }
    ]
  }
}

export function exportService({ db, now }: ServiceContext, desktop: Desktop) {
  /** The only file the window may ask to open. */
  let last: string | null = null

  return {
    /** Null when the person closed the dialog. */
    async report(actor: Actor, { format, ...query }: ParsedInputOf<'reports.export'>): Promise<ExportedFile | null> {
      requirePermission(actor, 'reports.view')
      const period = resolvePeriod(query, businessDate(now()))
      const document = buildReport(db.orm, actor, period, now())
      const target = await desktop.pickSave(`Misk rapport ${period.from} au ${period.to}.${format}`, format)
      if (!target) return null
      const content = format === 'xlsx' ? await toXlsx(document) : await desktop.renderPdf(toHtml(document), document.footer)
      try {
        fs.writeFileSync(target, content)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? ''
        if (['EBUSY', 'EPERM', 'EACCES'].includes(code)) {
          throw new AppError('CONFLICT', "Impossible d'écrire ce fichier. S'il est ouvert, fermez-le, ou choisissez un autre emplacement.")
        }
        if (code === 'ENOSPC') throw new AppError('CONFLICT', "Il n'y a plus assez de place sur ce disque.")
        throw error
      }
      last = target
      const name = path.basename(target)
      db.write((tx) =>
        recordAudit(tx, { at: now(), actor, action: 'report.exported', after: { fichier: name, du: period.from, au: period.to } })
      )
      return { name }
    },

    async openLast(actor: Actor): Promise<void> {
      requirePermission(actor, 'reports.view')
      if (!last || !fs.existsSync(last)) throw new AppError('NOT_FOUND', "Ce fichier n'existe plus.")
      await desktop.openFile(last)
    }
  }
}
