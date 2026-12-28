import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react'

declare const __HASH_ROUTING__: boolean
declare const __APP_URL__: string
const listeners = new Set<() => void>()
const current = () => (__HASH_ROUTING__ ? location.hash.slice(1) || '/' : location.pathname)
const subscribe = (l: () => void) => {
  listeners.add(l); addEventListener('popstate', l); addEventListener('hashchange', l)
  return () => { listeners.delete(l); removeEventListener('popstate', l); removeEventListener('hashchange', l) }
}
export const usePath = () => useSyncExternalStore(subscribe, current)
export const href = (to: string) => (__HASH_ROUTING__ ? '#' + to : to)
export const absoluteHref = (to: string) => (__HASH_ROUTING__ ? `${__APP_URL__}#${to}` : new URL(to, location.origin).toString())
export function navigate(to: string, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', href(to))
  listeners.forEach((l) => l())
  scrollTo(0, 0)
}
export function Link({ to, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...rest} href={href(to)} onClick={(e: MouseEvent) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault(); navigate(to)
  }} />
}
