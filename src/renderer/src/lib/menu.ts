import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'

const KEY = 'fragdesk.menu'
const wide = window.matchMedia('(width >= 64rem)')
const watchWidth = (onChange: () => void): (() => void) => {
  wide.addEventListener('change', onChange)
  return () => wide.removeEventListener('change', onChange)
}

export interface Menu {
  isOpen: boolean
  /** Open over the screen, in a window too narrow for both. */
  isFloating: boolean
  toggle: () => void
  /** Only when it hides the screen. */
  dismiss: () => void
}

/**
 * Open or closed, as this computer was left. A narrow window always starts
 * closed: opening the menu there covers the screen until something is chosen.
 * The page carries the state (`data-menu`), for the styles that depend on it.
 */
export function useMenu(): Menu {
  const isWide = useSyncExternalStore(watchWidth, () => wide.matches)
  const [isClosed, setClosed] = useState(() => localStorage.getItem(KEY) === 'closed')
  const [covers, setCovers] = useState(false)
  const isFloating = !isWide && covers
  const isOpen = isWide ? !isClosed : covers
  const toggle = (): void => {
    if (!isWide) return setCovers(!covers)
    localStorage.setItem(KEY, isClosed ? 'open' : 'closed')
    setClosed(!isClosed)
  }

  useLayoutEffect(() => {
    document.documentElement.dataset.menu = isOpen ? 'open' : 'rail'
    return () => void delete document.documentElement.dataset.menu
  }, [isOpen])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'b') {
        event.preventDefault()
        toggle()
      } else if (event.key === 'Escape' && isFloating) setCovers(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return { isOpen, isFloating, toggle, dismiss: () => setCovers(false) }
}
