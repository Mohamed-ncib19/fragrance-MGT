import { formatMoney } from '@shared/money'
import { formatNumber, formatQuantity } from '@shared/quantity'
import type { Cell, ReportDocument, Section } from './document'

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
/** Names come from people: nothing they type may become markup. */
export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (c) => ENTITIES[c]!)

const STYLE = `
  * { box-sizing: border-box; margin: 0; }
  body { color: #1b1917; font: 10pt/1.4 'Segoe UI', system-ui, sans-serif; font-variant-numeric: tabular-nums; }
  header { border-bottom: 2px solid #c58f45; padding-bottom: 10pt; }
  h1 { font-size: 18pt; font-weight: 600; }
  header p { color: #6d625a; }
  section { margin-top: 20pt; }
  h2 { font-size: 13pt; font-weight: 600; break-after: avoid; }
  .note { color: #6d625a; font-size: 9pt; }
  table { width: 100%; margin-top: 6pt; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th { background: #f3ebe4; text-align: left; font-weight: 600; }
  th, td { padding: 4pt 6pt; border-bottom: 1px solid #e9dfd7; vertical-align: top; }
  .n { text-align: right; white-space: nowrap; }
  tfoot td { border-top: 1.5px solid #1b1917; border-bottom: 0; font-weight: 600; }`

export function toHtml(document: ReportDocument): string {
  const show = (cell: Cell): string => {
    switch (cell.kind) {
      case 'text':
        return cell.value
      case 'date':
        return cell.value.split('-').reverse().join('/')
      case 'money':
        return cell.value === null ? '—' : formatMoney(cell.value, document.currency)
      case 'number':
        return cell.value === null ? '—' : formatNumber(cell.value * 1000)
      case 'percent':
        return cell.value === null ? '—' : `${(cell.value * 100).toFixed(1).replace('.', ',').replace('-', '−')}\u00a0%`
      case 'quantity':
        return formatQuantity(cell.value, cell.unit)
    }
  }
  const line = (section: Section, row: Cell[]): string =>
    `<tr>${row.map((cell, i) => `<td${section.columns[i]?.numeric ? ' class="n"' : ''}>${escapeHtml(show(cell))}</td>`).join('')}</tr>`
  const sections = document.sections.map((section) => {
    const head = section.columns.map((c) => `<th${c.numeric ? ' class="n"' : ''}>${escapeHtml(c.label)}</th>`).join('')
    const table = section.rows.length === 0
      ? `<p class="note">${escapeHtml(section.empty)}</p>`
      : `<table><thead><tr>${head}</tr></thead><tbody>${section.rows.map((row) => line(section, row)).join('')}</tbody>${
          section.total ? `<tfoot>${line(section, section.total)}</tfoot>` : ''
        }</table>`
    return `<section><h2>${escapeHtml(section.title)}</h2>${section.note ? `<p class="note">${escapeHtml(section.note)}</p>` : ''}${table}</section>`
  })
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(document.title)}</title><style>${STYLE}</style></head>
<body><header><h1>${escapeHtml(document.title)}</h1><p>${escapeHtml(document.boutique)}, ${escapeHtml(document.subtitle)}</p></header>${sections.join('')}</body></html>`
}
