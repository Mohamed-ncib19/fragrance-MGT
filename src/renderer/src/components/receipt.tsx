import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { createPortal } from 'react-dom'
import { formatAmount } from '@shared/money'
import type { SaleDetail } from '@shared/types'
import { useFormat, volume } from '@/lib/format'
import { appStateQuery, settingsQuery } from '@/lib/session'

const WIDTH = { '58mm': 'w-[48mm] text-[10px]', '80mm': 'w-[70mm] text-[11px]', A4: 'w-[120mm] text-[13px]' }

/** The ticket itself, as printed. */
export function Receipt({ sale }: { sale: SaleDetail }) {
  const { data: shop } = useQuery(settingsQuery)
  const { data: state } = useQuery(appStateQuery)
  const { currency, money, moment } = useFormat()
  if (!shop) return null
  const amount = (value: number): string => formatAmount(value, currency)
  const change = sale.receivedMillimes - sale.totalMillimes
  const row = (label: string, value: string, strong = false) => (
    <div className={strong ? 'flex justify-between gap-3 text-[1.25em] font-bold' : 'flex justify-between gap-3'}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  )
  return (
    <div className={`${WIDTH[shop.receiptWidth]} mx-auto grid gap-2 bg-white leading-snug text-black`}>
      <header className="grid justify-items-center gap-0.5 text-center">
        {state?.boutique?.logo && <img src={state.boutique.logo} alt="" className="mb-1 max-h-16 object-contain" />}
        <p className="text-[1.35em] font-bold">{shop.name}</p>
        {[shop.address, shop.phone, shop.showTaxId && shop.taxId ? `MF : ${shop.taxId}` : ''].filter(Boolean).map((text) => <p key={text}>{text}</p>)}
        {shop.receiptHeader && <p className="mt-1 whitespace-pre-line">{shop.receiptHeader}</p>}
      </header>
      <div className="border-y border-dashed border-black py-1.5">
        {row('Reçu', sale.number)}
        {row('Date', moment(sale.at))}
        {row('Vendeur', sale.userName)}
        {sale.customerName && row('Client', sale.customerName)}
      </div>
      <div className="grid gap-1.5">
        {sale.items.map((item) => (
          <div key={item.id}>
            <p className="font-semibold">{item.productName} {volume(item.volumeMilli)}</p>
            {row(`${item.quantity} × ${amount(item.unitPrice)}`, item.isReward ? 'Offert' : amount(item.gross))}
          </div>
        ))}
      </div>
      <div className="border-t border-dashed border-black pt-1.5">
        {(sale.discount > 0 || sale.rewards > 0) && row('Sous-total', amount(sale.subtotal))}
        {sale.discount > 0 && row('Remise', `−${amount(sale.discount)}`)}
        {sale.rewards > 0 && row('Fidélité', `−${amount(sale.rewards)}`)}
        {row('Total', money(sale.totalMillimes), true)}
        {sale.vat > 0 && row(`dont TVA ${sale.vatPercent}\u00a0%`, amount(sale.vat))}
        {sale.totalMillimes > 0 && row('Espèces', amount(sale.receivedMillimes))}
        {change > 0 && row('Monnaie rendue', amount(change))}
        {sale.refundedMillimes > 0 && row('Remboursé', `−${amount(sale.refundedMillimes)}`)}
      </div>
      {shop.receiptFooter && <p className="text-center whitespace-pre-line">{shop.receiptFooter}</p>}
    </div>
  )
}

/** Mount it to print: the ticket is placed outside the screen, then printed. */
export function PrintReceipt({ sale, onDone }: { sale: SaleDetail; onDone: () => void }) {
  useEffect(() => {
    let live = true
    const print = async (): Promise<void> => {
      // The logo and fonts must be there before the page is captured.
      await Promise.all([document.fonts.ready, ...[...document.querySelectorAll<HTMLImageElement>('.print-root img')].map((i) => i.decode().catch(() => undefined))])
      if (!live) return
      window.print()
      onDone()
    }
    void print()
    return () => void (live = false)
  }, [onDone])
  return createPortal(<div className="print-root"><Receipt sale={sale} /></div>, document.body)
}
