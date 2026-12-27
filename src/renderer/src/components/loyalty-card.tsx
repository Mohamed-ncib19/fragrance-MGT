import { Gift } from 'lucide-react'
import type { LoyaltyProgress } from '@shared/types'
import { plural } from '@/lib/format'

/**
 * Where a customer stands, counted up to the free bottle: 4 bought out of 5, the
 * fifth is offered.
 */
export function LoyaltyCard({ progress, title }: { progress: LoyaltyProgress; title: string }) {
  const { available, required, distinct, repeats } = progress
  const isEarned = available > 0
  const filled = isEarned ? required : progress.progress
  const total = required + 1
  const bottles = (n: number): string => (distinct ? plural(n, 'parfum différent', 'parfums différents') : plural(n, 'flacon'))
  return (
    <section aria-label={title} className="rounded-xl border border-gold/35 bg-accent">
      <div className="flex items-center gap-4 px-5 pt-4 pb-4">
        <div className="min-w-0 flex-1">
          <h3 className="font-medium">{title}</h3>
          <p className="mt-0.5 text-2xl leading-tight font-semibold tracking-tight">{filled} / {total}</p>
          <div
            role="progressbar" aria-label={`${title}, ${filled} sur ${total}`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={filled}
            className="mt-3 h-2 overflow-hidden rounded-full bg-input"
          >
            <div className="h-full rounded-full bg-gold" style={{ width: `${(filled / total) * 100}%` }} />
          </div>
        </div>
        <Gift className={isEarned ? 'size-11 shrink-0 text-gold' : 'size-11 shrink-0 text-gold/45'} strokeWidth={1.5} aria-hidden="true" />
      </div>
      <div className="border-t border-gold/25 px-5 py-3.5 text-center">
        <p className="font-semibold">{isEarned ? plural(available, 'parfum offert', 'parfums offerts') : `Encore ${bottles(required - filled)}`}</p>
        <p className="text-sm text-muted-foreground">{isEarned ? 'au prochain achat' : 'puis 1 parfum offert'}</p>
        {isEarned && progress.progress > 0 && (
          <p className="mt-1.5 text-sm text-muted-foreground">
            {progress.progress > 1 ? `Et déjà ${bottles(progress.progress)} comptés pour le suivant.` : `Et déjà ${bottles(1)} compté pour le suivant.`}
          </p>
        )}
        {!isEarned && repeats > 0 && (
          <p className="mt-1.5 text-sm text-muted-foreground">Un même parfum ne compte qu'une fois : il en faut un autre pour avancer.</p>
        )}
      </div>
    </section>
  )
}
