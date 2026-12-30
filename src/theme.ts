import { effect } from '@preact/signals'
import { settings } from './state'

/** The muted palette. Black and white carry the page; these only mark things. */
export const TONES: Record<string, string> = {
  rose: '#B0797B',
  clay: '#B98A6B',
  ochre: '#B09A5B',
  sage: '#7F9A7A',
  teal: '#6B9490',
  blue: '#6F8CA8',
  plum: '#8E7BA3',
  stone: '#8A8A86',
}
export const BACKS: [string, string][] = [
  ['plain', 'Plain'], ['paper', 'Warm paper'], ['mist', 'Mist'], ['dusk', 'Dusk'], ['field', 'Field'], ['sea', 'Sea'],
  ['lines', 'Lines'], ['grid', 'Grid'], ['dots', 'Dots'],
]
const wide = matchMedia('(prefers-color-scheme: dark)')
export const isDark = () => document.documentElement.dataset.theme === 'dark'
/** Called after the look changes, so drawings can repaint in the new ink colour. */
export const onTheme = new Set<() => void>()

export function applyTheme() {
  const paint = () => {
    const s = settings.value
    const root = document.documentElement
    const dark = s.theme === 'dark' || (s.theme === 'auto' && wide.matches)
    const was = root.dataset.theme
    root.dataset.theme = dark ? 'dark' : 'light'
    root.dataset.back = s.back
    root.dataset.look = s.look
    root.toggleAttribute('data-cool', s.cool)
    const tone = TONES[s.accent]
    root.style.setProperty('--accent', tone ?? 'var(--ink)')
    root.style.setProperty('--on-accent', tone ? '#000' : 'var(--sheet)')
    root.style.setProperty('--round', `${s.round}px`)
    root.style.setProperty('--size', `${s.size}px`)
    if (was !== root.dataset.theme) onTheme.forEach((f) => f())
  }
  effect(paint)
  wide.addEventListener('change', paint)
}
