import { useState, type ReactNode } from 'react'
import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
  type TooltipContentProps
} from 'recharts'
import type { BucketUnit } from '@shared/period'
import type { FinanceBucket, FinanceSummary, Report, TrendPoint } from '@shared/types'
import { plural, useFormat, volume } from '@/lib/format'
import { EmptyState, Panel } from '@/components/feedback'
import { longKey, shortKey } from '@/components/period'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

/** Whole units on the axis: 0, 500, 1 500, 12 k. */
const axisAmount = (millimes: number): string => {
  const units = millimes / 1000
  return Math.abs(units) >= 10_000 ? `${(units / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k` : units.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
}
const TICK = { fill: 'var(--muted-foreground)', fontSize: 12 }
const MARGIN = { top: 8, right: 12, bottom: 0, left: 0 }
const isEmpty = (points: TrendPoint[]): boolean => points.every((p) => p.revenueMillimes === 0 && !p.previousMillimes)

function Key({ dashed = false, children }: { dashed?: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span aria-hidden="true" className={dashed ? 'w-4 border-t-2 border-dashed border-muted-foreground/60' : 'w-4 border-t-2 border-gold'} />
      {children}
    </span>
  )
}

function PointTooltip({ active, payload, unit, withPrevious }: Partial<TooltipContentProps> & { unit: BucketUnit; withPrevious: boolean }) {
  const { money } = useFormat()
  const point = active ? (payload?.[0]?.payload as TrendPoint | undefined) : undefined
  if (!point) return null
  return (
    <div className="grid gap-1 rounded-lg border bg-popover px-3 py-2 text-sm shadow-md">
      <p className="text-xs text-muted-foreground first-letter:uppercase">{longKey(point.key, unit)}</p>
      <p><span className="font-semibold">{money(point.revenueMillimes)}</span>, {plural(point.saleCount, 'vente')}</p>
      {withPrevious && point.previousMillimes !== null && <p className="text-xs text-muted-foreground">Période précédente : {money(point.previousMillimes)}</p>}
    </div>
  )
}

const NoSales = () => <EmptyState title="Aucune vente sur cette période" description="Choisissez une autre période, ou encaissez une première vente." />

/** Revenue of the period, over the previous one at the same position. */
export function TrendChart({ points, unit, label }: { points: TrendPoint[]; unit: BucketUnit; label: string }) {
  if (isEmpty(points)) return <NoSales />
  return (
    <>
      <div className="flex flex-wrap gap-4 pb-3"><Key>{label}</Key><Key dashed>Période précédente</Key></div>
      <div className="h-64" role="img" aria-label={`Évolution du chiffre d'affaires, ${label.toLowerCase()}`}>
        <ResponsiveContainer>
          <ComposedChart data={points} margin={MARGIN} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="key" tickFormatter={(key: string) => shortKey(key, unit)} tick={TICK} tickLine={false} axisLine={{ stroke: 'var(--input)' }} minTickGap={14} />
            <YAxis tickFormatter={axisAmount} tick={TICK} tickLine={false} axisLine={false} width="auto" />
            <Tooltip content={<PointTooltip unit={unit} withPrevious />} cursor={{ stroke: 'var(--input)' }} isAnimationActive={false} />
            <Line dataKey="previousMillimes" type="linear" stroke="var(--muted-foreground)" strokeOpacity={0.6} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} />
            <Area
              dataKey="revenueMillimes" type="linear" stroke="var(--gold)" strokeWidth={2} fill="var(--gold)" fillOpacity={0.12} isAnimationActive={false}
              dot={points.length === 1 ? { r: 4, fill: 'var(--gold)' } : false} activeDot={{ r: 5, fill: 'var(--gold)', stroke: 'var(--card)', strokeWidth: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

/** Sales per hour, day or month, with the same figures as a table. */
export function RevenueBars({ report }: { report: Report }) {
  const { money } = useFormat()
  const { trend: points, unit } = report
  const [asTable, setAsTable] = useState(false)
  const by = { hour: 'heure', day: 'jour', month: 'mois' }[unit]
  const filled = points.filter((p) => p.saleCount > 0 || p.revenueMillimes !== 0)
  return (
    <Panel>
      <div className="flex items-center justify-between gap-4 px-5 pt-4 pb-3">
        <h2 className="text-lg font-semibold">Ventes par {by}</h2>
        {filled.length > 0 && <Button variant="ghost" size="sm" onClick={() => setAsTable((v) => !v)}>{asTable ? 'Voir le graphique' : 'Voir les chiffres'}</Button>}
      </div>
      {filled.length === 0 && <NoSales />}
      {filled.length > 0 && !asTable && (
        <div className="h-72 px-4 pb-4" role="img" aria-label={`Chiffre d'affaires par ${by}`}>
          <ResponsiveContainer>
            <BarChart data={points} margin={MARGIN} accessibilityLayer={false} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="key" tickFormatter={(key: string) => shortKey(key, unit)} tick={TICK} tickLine={false} axisLine={{ stroke: 'var(--input)' }} minTickGap={6} />
              <YAxis tickFormatter={axisAmount} tick={TICK} tickLine={false} axisLine={false} width="auto" />
              <Tooltip content={<PointTooltip unit={unit} withPrevious={false} />} cursor={{ fill: 'var(--muted)', stroke: 'none' }} isAnimationActive={false} />
              <Bar dataKey="revenueMillimes" fill="var(--gold)" maxBarSize={24} radius={[4, 4, 0, 0]} activeBar={{ fill: 'var(--gold-deep)' }} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      {filled.length > 0 && asTable && (
        <div className="max-h-72 overflow-y-auto border-t">
          <Table>
            <TableHeader><TableRow><TableHead className="pl-5 first-letter:uppercase">{by}</TableHead><TableHead className="text-right">Ventes</TableHead><TableHead className="pr-5 text-right">Chiffre d'affaires</TableHead></TableRow></TableHeader>
            <TableBody>
              {filled.map((p) => (
                <TableRow key={p.key}><TableCell className="pl-5 first-letter:uppercase">{longKey(p.key, unit)}</TableCell><TableCell className="text-right">{p.saleCount}</TableCell><TableCell className="pr-5 text-right">{money(p.revenueMillimes)}</TableCell></TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Panel>
  )
}

function ResultTooltip({ active, payload, unit }: Partial<TooltipContentProps> & { unit: BucketUnit }) {
  const { money } = useFormat()
  const bucket = active ? (payload?.[0]?.payload as FinanceBucket | undefined) : undefined
  if (!bucket) return null
  const rows: [string, number | null][] = [
    ["Chiffre d'affaires", bucket.netRevenueMillimes], ['Coût des parfums', bucket.costMillimes], ['Dépenses', bucket.expensesMillimes], ['Bénéfice net', bucket.netProfitMillimes]
  ]
  return (
    <div className="grid gap-1.5 rounded-lg border bg-popover px-3.5 py-2.5 text-sm shadow-md">
      <p className="text-xs text-muted-foreground first-letter:uppercase">{longKey(bucket.key, unit)}, {plural(bucket.saleCount, 'vente')}</p>
      <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-0.5">
        {rows.map(([label, value]) => (
          <div key={label} className="contents last:font-semibold"><dt>{label}</dt><dd className="text-right">{value === null ? '—' : money(value)}</dd></div>
        ))}
      </dl>
    </div>
  )
}

/** What came in and what was left of it, day by day or month by month, with the same figures as a table. */
export function ResultChart({ summary }: { summary: FinanceSummary }) {
  const { money } = useFormat()
  const [asTable, setAsTable] = useState(false)
  const { buckets, unit } = summary
  const rows = buckets.filter((b) => b.saleCount > 0 || b.netRevenueMillimes !== 0 || b.expensesMillimes !== 0).reverse()
  // One single day has nothing to be compared with: its figures are above.
  if (buckets.length < 2 || rows.length === 0) return null
  const revenue = summary.current.vatMillimes === 0 ? "Chiffre d'affaires" : "Chiffre d'affaires hors TVA"
  const title = unit === 'day' ? 'Jour par jour' : 'Mois par mois'
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 pt-4 pb-3">
        <h2 className="mr-auto text-lg font-semibold">{title}</h2>
        {!asTable && (
          <>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><span aria-hidden="true" className="size-2.5 rounded-xs bg-gold" />{revenue}</span>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><span aria-hidden="true" className="w-4 border-t-2 border-primary" />Bénéfice net</span>
          </>
        )}
        <Button variant="ghost" size="sm" onClick={() => setAsTable((v) => !v)}>{asTable ? 'Voir le graphique' : 'Voir les chiffres'}</Button>
      </div>
      {!asTable && (
        <div className="h-72 px-4 pb-4" role="img" aria-label={`${revenue} et bénéfice net, ${title.toLowerCase()}`}>
          <ResponsiveContainer>
            <ComposedChart data={buckets} margin={MARGIN} accessibilityLayer={false} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="key" tickFormatter={(key: string) => shortKey(key, unit)} tick={TICK} tickLine={false} axisLine={false} minTickGap={6} />
              <YAxis tickFormatter={axisAmount} tick={TICK} tickLine={false} axisLine={false} width="auto" />
              <Tooltip content={<ResultTooltip unit={unit} />} cursor={{ fill: 'var(--muted)', stroke: 'none' }} isAnimationActive={false} />
              <Bar dataKey="netRevenueMillimes" fill="var(--gold)" maxBarSize={28} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <ReferenceLine y={0} stroke="var(--input)" />
              {/* Where a cost is missing the profit is unknown: the line stops rather than guess. */}
              <Line
                dataKey="netProfitMillimes" type="linear" stroke="var(--primary)" strokeWidth={2} connectNulls={false} isAnimationActive={false}
                dot={{ r: 3, fill: 'var(--primary)', stroke: 'var(--card)', strokeWidth: 1.5 }} activeDot={{ r: 5, fill: 'var(--primary)', stroke: 'var(--card)', strokeWidth: 2 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      {asTable && (
        <div className="border-t">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">{unit === 'day' ? 'Jour' : 'Mois'}</TableHead>
                <TableHead className="text-right">Ventes</TableHead>
                <TableHead className="text-right">{revenue}</TableHead>
                <TableHead className="text-right">Coût des parfums</TableHead>
                <TableHead className="text-right">Dépenses</TableHead>
                <TableHead className="pr-5 text-right">Bénéfice net</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((b) => (
                <TableRow key={b.key}>
                  <TableCell className="py-3 pl-5 font-medium first-letter:uppercase">{longKey(b.key, unit)}</TableCell>
                  <TableCell className="text-right">{b.saleCount}</TableCell>
                  <TableCell className="text-right">{money(b.netRevenueMillimes)}</TableCell>
                  <TableCell className="text-right">{b.costMillimes === null ? '—' : money(b.costMillimes)}</TableCell>
                  <TableCell className="text-right">{money(b.expensesMillimes)}</TableCell>
                  <TableCell className={(b.netProfitMillimes ?? 0) < 0 ? 'pr-5 text-right font-medium text-destructive' : 'pr-5 text-right font-medium'}>{b.netProfitMillimes === null ? '—' : money(b.netProfitMillimes)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Panel>
  )
}

/** Light to dark, small to large bottle. */
const SIZES = ['#e3c08c', '#c58f45', '#8f5f22', '#573811']

export function SizeShare({ sizes }: { sizes: Report['bySize'] }) {
  const total = sizes.reduce((sum, s) => sum + s.bottles, 0)
  // Beyond four parts a ring is unreadable: the least sold are grouped.
  const main = [...sizes].sort((a, b) => b.bottles - a.bottles).slice(0, sizes.length > 4 ? 3 : 4).sort((a, b) => a.volumeMilli - b.volumeMilli)
  const others = total - main.reduce((sum, s) => sum + s.bottles, 0)
  const parts = [
    ...main.map((s, i) => ({ label: volume(s.volumeMilli), bottles: s.bottles, fill: SIZES[main.length === 1 ? 1 : i]! })),
    ...(others > 0 ? [{ label: 'Autres', bottles: others, fill: 'var(--input)' }] : [])
  ]
  if (total === 0) return <EmptyState title="Rien à répartir" description="Aucun flacon vendu sur cette période." />
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4 px-5 pb-5">
      <div className="relative size-40" aria-hidden="true">
        <ResponsiveContainer>
          <PieChart accessibilityLayer={false}>
            <Pie data={parts} dataKey="bottles" nameKey="label" innerRadius="66%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="var(--card)" strokeWidth={2} isAnimationActive={false}>
              {parts.map((part) => <Cell key={part.label} fill={part.fill} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 grid place-content-center text-center">
          <p className="text-xl leading-none font-semibold">{total}</p>
          <p className="mt-1 text-xs text-muted-foreground">{total > 1 ? 'flacons' : 'flacon'}</p>
        </div>
      </div>
      <ul className="grid gap-2 text-sm">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center gap-2.5">
            <span className="size-2.5 rounded-full" style={{ background: part.fill }} aria-hidden="true" />
            <span className="w-14">{part.label}</span>
            <span className="font-medium">{Math.round((part.bottles / total) * 100)}{'\u00a0'}%</span>
            <span className="text-muted-foreground">{plural(part.bottles, 'flacon')}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
