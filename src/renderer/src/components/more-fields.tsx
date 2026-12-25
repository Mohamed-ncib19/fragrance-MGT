import { useId, useState, type ReactNode } from 'react'
import { cn } from 'cn'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** What most people leave empty: one click away. Opens by itself when it holds a mistake. */
export function MoreFields({ label, hint, startOpen = false, hasError, children }: {
  label: string
  hint: string
  startOpen?: boolean
  hasError: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(startOpen)
  const id = useId()
  const shown = open || hasError
  return (
    <div className="border-t pt-4">
      <Button type="button" variant="ghost" className="-ml-2.5 h-auto py-1.5 text-left" aria-expanded={shown} aria-controls={id} onClick={() => setOpen(!shown)}>
        <ChevronDown className={cn('transition-transform', !shown && '-rotate-90')} />
        <span>
          <span className="block font-medium">{label}</span>
          {!shown && <span className="block text-[0.8rem] font-normal text-muted-foreground">{hint}</span>}
        </span>
      </Button>
      <div id={id} hidden={!shown} className="mt-4 grid gap-5">{children}</div>
    </div>
  )
}
