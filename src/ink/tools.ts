import { effect, signal } from '@preact/signals'
import type { Brush } from './stroke'

export type Tool = Brush | 'eraser' | 'lasso'
export type Style = { c: string; w: number; o: number }
type Saved = { tool: Tool; styles: Record<Brush, Style>; whole: boolean; wipe: number; own: string[] }

const first: Saved = {
  tool: 'pen',
  styles: {
    pen: { c: 'ink', w: 2.6, o: 1 },
    fountain: { c: 'ink', w: 4, o: 1 },
    mono: { c: 'blue', w: 2.4, o: 1 },
    marker: { c: 'ochre', w: 20, o: 0.42 },
    pencil: { c: 'ink', w: 2.4, o: 0.85 },
    crayon: { c: 'rose', w: 9, o: 0.95 },
    water: { c: 'teal', w: 24, o: 0.5 },
  },
  whole: false,
  wipe: 12,
  own: [],
}
/** The five thicknesses offered for each tool. */
export const WIDTHS: Record<Brush, number[]> = {
  pen: [1.4, 2.6, 4, 6.5, 10],
  fountain: [2.4, 4, 6, 9, 14],
  mono: [1.2, 2.4, 4, 7, 11],
  marker: [10, 15, 20, 28, 40],
  pencil: [1.6, 2.4, 3.6, 5.5, 8],
  crayon: [5, 9, 14, 20, 30],
  water: [14, 24, 36, 52, 74],
}
export const NAMES: Record<Tool, string> = { pen: 'Pen', fountain: 'Fountain pen', mono: 'Monoline', marker: 'Highlighter', pencil: 'Pencil', crayon: 'Crayon', water: 'Watercolour', eraser: 'Eraser', lasso: 'Lasso' }

const KEY = 'study-desk/tools'
const old: Partial<Saved> = JSON.parse(localStorage.getItem(KEY) ?? '{}')
export const tool = signal<Tool>(old.tool ?? first.tool)
export const styles = signal({ ...first.styles, ...old.styles })
/** Eraser takes the whole stroke instead of only the part it touches. */
export const whole = signal(old.whole ?? false)
export const wipe = signal(old.wipe ?? 12)
/** Colours the person mixed themselves, newest first. */
export const own = signal<string[]>(old.own ?? [])
export const ruler = signal<{ x: number; y: number; a: number } | null>(null)
/** The drawing tools are open. With a mouse this is also what turns drawing on. */
export const inkOn = signal(false)
/** Where the Pencil was held still: the small tool set opens there. */
export const tip = signal<{ x: number; y: number } | null>(null)
export const penSeen = signal(localStorage.getItem('study-desk/pen') === '1')
export function sawPen() {
  if (penSeen.value) return
  penSeen.value = true
  localStorage.setItem('study-desk/pen', '1')
}
effect(() => localStorage.setItem(KEY, JSON.stringify({ tool: tool.value, styles: styles.value, whole: whole.value, wipe: wipe.value, own: own.value })))

export const isBrush = (t: Tool): t is Brush => t !== 'eraser' && t !== 'lasso'
let before: Tool = 'pen'
export function choose(t: Tool) {
  if (t !== tool.value) before = tool.value
  tool.value = t
}
export const swapBack = () => choose(before)
export const restyle = (t: Brush, part: Partial<Style>) => (styles.value = { ...styles.value, [t]: { ...styles.value[t], ...part } })
