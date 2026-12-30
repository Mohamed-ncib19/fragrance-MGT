import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from 'cn'
import { Popover } from 'radix-ui'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppIcon } from '@/components/brand/logo'
import { Button } from '@/components/ui/button'
import type { GuideStep } from '@/lib/guide'

interface Box { top: number; left: number; width: number; height: number }

const GAP = 6
/** A target that never appears must not leave the person in front of a dark screen. */
const PATIENCE = 1500

function boxOf(element: Element): Box | null {
  const { top, left, right, bottom, width } = element.getBoundingClientRect()
  if (width === 0) return null
  // A list taller than the window is lit up to the edge of the window.
  const from = { top: Math.max(GAP, top - GAP), left: Math.max(GAP, left - GAP) }
  return {
    ...from,
    width: Math.min(innerWidth - GAP, right + GAP) - from.left,
    height: Math.min(innerHeight - GAP, bottom + GAP) - from.top
  }
}

/** Room the message needs, with its margins. */
const ROOM = { width: 400, height: 270 }
type Side = 'top' | 'right' | 'bottom' | 'left'

/** Beside what is lit where there is room, otherwise inside it, at the bottom. */
function place(box: Box | null): { anchor: Box; side: Side; isInside: boolean } {
  if (!box) return { anchor: { top: innerHeight / 2 - 150, left: innerWidth / 2, width: 0, height: 0 }, side: 'bottom', isInside: true }
  const [right, bottom] = [box.left + box.width, box.top + box.height]
  const fits: Record<Side, boolean> = {
    right: innerWidth - right >= ROOM.width, bottom: innerHeight - bottom >= ROOM.height, top: box.top >= ROOM.height, left: box.left >= ROOM.width
  }
  // The menu is on the left edge: its message reads better on its right.
  const order: Side[] = box.left < 60 ? ['right', 'bottom', 'top', 'left'] : ['bottom', 'left', 'right', 'top']
  const side = order.find((s) => fits[s])
  if (side) return { anchor: box, side, isInside: false }
  return { anchor: { top: bottom - 20, left: box.left + box.width / 2, width: 0, height: 0 }, side: 'top', isInside: true }
}

/** Follows the target while it loads, moves or changes size. Null: nothing to point at. */
function useTarget(step: GuideStep): Box | null {
  const [box, setBox] = useState<Box | null>(null)
  useEffect(() => {
    const since = performance.now()
    let shown: Element | null = null
    let frame = 0
    const look = (): void => {
      const found = step.target?.map((name) => document.querySelector(`[data-guide="${name}"]`)).find((e) => e && e.getClientRects().length > 0) ?? null
      if (found && found !== shown) {
        shown = found
        found.scrollIntoView({ block: 'nearest' })
      }
      const next = found && boxOf(found)
      if (next || !step.target || performance.now() - since > PATIENCE) {
        setBox((now) => (now && next && (Object.keys(next) as (keyof Box)[]).every((k) => Math.abs(now[k] - next[k]) < 0.5) ? now : next))
      }
      frame = requestAnimationFrame(look)
    }
    look()
    return () => cancelAnimationFrame(frame)
  }, [step])
  return box
}

/**
 * Darkens the window, lights what each step speaks of and explains it beside.
 * The rest cannot be clicked meanwhile; Escape or "Passer" always leaves.
 */
export function Guide({ steps, onClose }: { steps: GuideStep[]; onClose: () => void }) {
  const [index, setIndex] = useState(0)
  const step = steps[index]!
  const box = useTarget(step)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const titleId = useId()
  // The welcome is not a step of the visit.
  const hasWelcome = !steps[0]!.target
  const isWelcome = hasWelcome && index === 0
  const isLast = index === steps.length - 1
  const count = steps.length - (hasWelcome ? 1 : 0)
  const { at } = step
  useEffect(() => {
    if (at && at !== pathname) void navigate(at)
  }, [at, pathname, navigate])

  const go = (change: number): void => {
    const next = index + change
    if (next >= steps.length) onClose()
    else if (next >= 0) setIndex(next)
  }
  // On the window: a click on the dark part takes the focus away from the message.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, steps.length - 1))
      if (event.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [steps.length])
  const { anchor, side, isInside } = place(box)
  const moving = 'absolute transition-[top,left,width,height] duration-300 ease-out'

  return (
    <Popover.Root open modal>
      {createPortal(
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-60 animate-in overflow-hidden duration-300 fade-in-0">
          <div
            data-testid="guide-light"
            className={cn(moving, 'rounded-xl shadow-[0_0_0_200vmax_rgb(18_15_13/0.68)]', box && 'ring-2 ring-gold')}
            style={box ?? anchor}
          />
          <Popover.Anchor asChild><div className={moving} style={anchor} /></Popover.Anchor>
        </div>,
        document.body
      )}
      <Popover.Portal>
        <Popover.Content
          aria-modal="true" aria-labelledby={titleId} side={side} sideOffset={isInside ? 0 : 14}
          align={side === 'right' && anchor.height > 200 ? 'start' : 'center'} collisionPadding={16} updatePositionStrategy="always"
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={onClose}
          className="z-61 w-[23rem] rounded-xl bg-popover p-5 text-popover-foreground shadow-xl outline-none"
        >
          <div aria-live="polite">
            {isWelcome && <AppIcon className="mb-4" />}
            <div className="flex items-baseline justify-between gap-4">
              <h2 id={titleId} className={isWelcome ? 'text-2xl font-semibold tracking-tight' : 'text-lg leading-snug font-semibold'}>{step.title}</h2>
              {!isWelcome && count > 1 && <p className="shrink-0 text-sm text-muted-foreground">{index + (hasWelcome ? 0 : 1)} sur {count}</p>}
            </div>
            <p className="mt-1.5 text-[0.95rem] leading-relaxed text-muted-foreground">{step.text}</p>
          </div>
          <div className="mt-5 flex items-center gap-2">
            {!isLast && <Button variant="ghost" className="-ml-2.5 text-muted-foreground" onClick={onClose}>Passer la visite</Button>}
            <div className="ml-auto flex gap-1.5">
              {!isWelcome && index > 0 && <Button variant="ghost" onClick={() => go(-1)}>Précédent</Button>}
              <Button autoFocus onClick={() => go(1)}>{isWelcome ? 'Commencer' : isLast ? 'Terminer' : 'Suivant'}</Button>
            </div>
          </div>
          {!isInside && <Popover.Arrow width={16} height={8} className="fill-popover" />}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
