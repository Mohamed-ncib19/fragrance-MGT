import ExcelJS from 'exceljs'
import { CURRENCIES, type CurrencyCode } from '@shared/money'
import type { Cell, ReportDocument } from './document'

const GOLD = 'FFC58F45'
const INK = 'FF1B1917'
const SAND = 'FFF3EBE4'

/** Real numbers and dates, so that the owner can add them up and sort them. */
function write(target: ExcelJS.Cell, cell: Cell, currency: CurrencyCode): void {
  switch (cell.kind) {
    case 'text':
      target.value = cell.value
      return
    case 'date': {
      const [y, m, d] = cell.value.split('-').map(Number) as [number, number, number]
      target.value = new Date(Date.UTC(y, m - 1, d))
      target.numFmt = 'dd/mm/yyyy'
      target.alignment = { horizontal: 'left' }
      return
    }
    case 'money':
      target.value = cell.value === null ? '—' : cell.value / 1000
      target.numFmt = `#,##0.${'0'.repeat(CURRENCIES[currency].decimals)}`
      break
    case 'percent':
      target.value = cell.value === null ? '—' : cell.value
      target.numFmt = '0.0%'
      break
    case 'number':
      target.value = cell.value === null ? '—' : cell.value
      target.numFmt = '#,##0'
      break
    case 'quantity':
      target.value = cell.value / 1000
      target.numFmt = `${cell.value % 1000 === 0 ? '#,##0' : '#,##0.0##'}${cell.unit === 'piece' ? '' : ` "${cell.unit}"`}`
  }
  target.alignment = { horizontal: 'right' }
}

/** One sheet per section. */
export async function toXlsx(document: ReportDocument): Promise<Buffer> {
  const book = new ExcelJS.Workbook()
  book.creator = document.boutique
  for (const section of document.sections) {
    const sheet = book.addWorksheet(section.title.replace(/[\\/*?:[\]]/g, ' ').slice(0, 31), {
      views: [{ state: 'frozen', ySplit: 5, showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
    })
    section.columns.forEach((column, i) => (sheet.getColumn(i + 1).width = column.width))
    sheet.getCell(1, 1).value = document.boutique
    sheet.getCell(1, 1).font = { bold: true, size: 14, color: { argb: INK } }
    sheet.getCell(2, 1).value = `${section.title}, ${document.subtitle}`
    sheet.getCell(3, 1).value = section.note ?? ''
    sheet.getCell(3, 1).font = { italic: true, color: { argb: 'FF6D625A' } }
    section.columns.forEach((column, i) => {
      const cell = sheet.getCell(5, i + 1)
      cell.value = column.label
      cell.font = { bold: true, color: { argb: INK } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SAND } }
      cell.border = { bottom: { style: 'medium', color: { argb: GOLD } } }
      cell.alignment = { horizontal: column.numeric ? 'right' : 'left', vertical: 'middle' }
    })
    if (section.rows.length === 0) sheet.getCell(6, 1).value = section.empty
    section.rows.forEach((row, r) => row.forEach((cell, c) => write(sheet.getCell(6 + r, c + 1), cell, document.currency)))
    section.total?.forEach((cell, c) => {
      const target = sheet.getCell(6 + section.rows.length, c + 1)
      write(target, cell, document.currency)
      target.font = { bold: true }
      target.border = { top: { style: 'thin', color: { argb: INK } } }
    })
  }
  return Buffer.from(await book.xlsx.writeBuffer())
}
