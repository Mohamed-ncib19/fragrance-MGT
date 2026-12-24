import { useId } from 'react'
import { cn } from 'cn'

/**
 * A perfume bottle filled to `level` (0 to 1). It always represents a real
 * quantity: a step reached, a stock level, a loyalty count. Never decoration.
 */
export function Flacon({ level, label, className }: { level: number; label: string; className?: string }) {
  const clip = useId()
  const filled = Math.min(1, Math.max(0, level))
  return (
    <svg viewBox="0 0 64 96" role="img" aria-label={label} className={cn('text-gold', className)}>
      <clipPath id={clip}>
        <rect x="13" y="30" width="38" height="56" rx="5" />
      </clipPath>
      <rect x="22" y="2" width="20" height="13" rx="3" fill="currentColor" />
      <rect x="27" y="17" width="10" height="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <rect x="8.75" y="24.75" width="46.5" height="66.5" rx="9" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <g clipPath={`url(#${clip})`}>
        <rect
          x="13" y="30" width="38" height="56" fill="currentColor"
          className="transition-transform duration-700 ease-out"
          style={{ transform: `translateY(${(1 - filled) * 56}px)` }}
        />
      </g>
    </svg>
  )
}
