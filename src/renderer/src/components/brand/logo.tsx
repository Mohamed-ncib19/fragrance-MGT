import { cn } from 'cn'
import icon from '@/assets/icon.png'
import mark from '@/assets/mark.png'
import wordmark from '@/assets/wordmark.png'

/** The bottle of the logo. For dark grounds only. */
export const Mark = ({ className }: { className?: string }) => <img src={mark} alt="" className={cn('object-contain', className)} />

/** The bottle on its black tile, for light grounds. */
export const AppIcon = ({ className }: { className?: string }) => <img src={icon} alt="" className={cn('size-11', className)} />

/** Bottle and name, for dark grounds. */
export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-3', className)} role="img" aria-label="FragDesk">
      <Mark className="h-12" />
      <img src={wordmark} alt="" className="mt-2 h-7" />
    </div>
  )
}
