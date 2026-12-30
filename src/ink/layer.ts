import { TONES } from '../theme'
import { bounds, type Box, type Brush, curve, decode, encode, evenWidth, type Pts, ribbon, type Stroke } from './stroke'

export const PAGE = 820
const TILE = 512

/** A stroke on the open page. `ay` is its present height on the page; the saved form counts from its block instead. */
export type Item = { i: string; t: Brush; c: string; w: number; o: number; b?: string; x: number; ay: number; y: number; p: Pts; box: Box; k: number; path?: Path2D }

export const toItem = (s: Stroke, k: number): Item => {
  const p = decode(s.d)
  return { i: s.i, t: s.t, c: s.c, w: s.w, o: s.o, b: s.b, x: s.x, y: s.y, ay: s.y, p, box: bounds(p, s.w), k }
}
const r2 = (n: number) => Math.round(n * 100) / 100
export const toStroke = (a: Item): Stroke => ({ i: a.i, t: a.t, c: a.c, w: r2(a.w), o: r2(a.o), ...(a.b ? { b: a.b } : {}), x: r2(a.x), y: r2(a.y), d: encode(a.p) })

let inkColour = '#000'
export const hue = (c: string) => (c === 'ink' ? inkColour : (TONES[c] ?? c))

// ---------- paper grain for pencil, crayon and watercolour ----------
const grains = new Map<string, CanvasPattern | string>()
function grain(kind: 'pencil' | 'crayon' | 'water', colour: string): CanvasPattern | string {
  const key = kind + colour
  const had = grains.get(key)
  if (had) return had
  const n = 160
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d')!
  g.fillStyle = colour
  g.fillRect(0, 0, n, n)
  const px = g.getImageData(0, 0, n, n)
  // Fixed seed: a stroke must look the same every time it is painted.
  let s = 7
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const cell = kind === 'water' ? 20 : kind === 'crayon' ? 4 : 2
  const m = n / cell
  const knots = Array.from({ length: m * m }, rnd)
  const at = (x: number, y: number) => knots[(y % m) * m + (x % m)]
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / cell, v = y / cell, i = u | 0, j = v | 0, a = u - i, b = v - j
      const soft = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
      const v1 = kind === 'pencil' ? 0.34 + soft * 0.75 + (rnd() - 0.5) * 0.5 : kind === 'crayon' ? (soft + (rnd() - 0.5) * 0.35 > 0.36 ? 0.93 : 0.12) : 0.62 + soft * 0.5
      px.data[(y * n + x) * 4 + 3] = Math.max(0, Math.min(1, v1)) * 255
    }
  g.putImageData(px, 0, 0)
  const pat = g.createPattern(c, 'repeat')!
  pat.setTransform(new DOMMatrix().scale(0.5))
  grains.set(key, pat)
  return pat
}
export const fillOf = (t: Brush, c: string) => (t === 'pencil' || t === 'crayon' || t === 'water' ? grain(t, hue(c)) : hue(c))

function shape(a: Item): Path2D {
  if (a.path) return a.path
  const path = new Path2D()
  if (evenWidth(a.t) && a.p.length > 3) {
    const q = curve(a.p, 3)
    path.moveTo(q[0], q[1])
    for (let i = 3; i < q.length; i += 3) path.lineTo(q[i], q[i + 1])
  } else ribbon(curve(a.p, Math.max(1.2, a.w * 0.22)), a.w, path)
  return (a.path = path)
}
export function paint(g: CanvasRenderingContext2D, a: Item, dy = 0) {
  g.save()
  g.translate(a.x, a.ay + dy)
  g.globalAlpha = a.o
  const path = shape(a)
  if (evenWidth(a.t) && a.p.length > 3) {
    g.strokeStyle = hue(a.c)
    g.lineWidth = a.w * a.p[2]
    g.lineCap = g.lineJoin = 'round'
    g.stroke(path)
  } else {
    g.fillStyle = fillOf(a.t, a.c)
    g.fill(path)
  }
  g.restore()
}

type Tile = { at: number; hold: HTMLDivElement; c?: HTMLCanvasElement; stale: boolean }
/** Finished ink. Only the tiles near the visible part of the page own a canvas. */
export class Layer {
  items: Item[] = []
  hidden = new Set<Item>()
  private tiles: Tile[] = []
  private near: IntersectionObserver
  private raf = 0
  constructor(private box: HTMLElement, scroller: HTMLElement | null, private res: () => number) {
    this.near = new IntersectionObserver((es) => {
      for (const e of es) {
        const t = this.tiles[Number((e.target as HTMLElement).dataset.n)]
        if (!t) continue
        if (e.isIntersecting && !t.c) {
          t.c = document.createElement('canvas')
          t.hold.append(t.c)
          this.paintTile(t)
        } else if (!e.isIntersecting && t.c) {
          // Zero size frees the memory at once in Safari.
          t.c.width = t.c.height = 0
          t.c.remove()
          t.c = undefined
        }
      }
    }, { root: scroller, rootMargin: '300px 0px' })
    this.recolour()
  }
  height(h: number) {
    const n = Math.ceil(h / TILE)
    while (this.tiles.length < n) {
      const hold = document.createElement('div')
      hold.className = 'tile'
      hold.dataset.n = String(this.tiles.length)
      hold.style.top = `${this.tiles.length * TILE}px`
      this.box.append(hold)
      this.tiles.push({ at: this.tiles.length * TILE, hold, stale: false })
      this.near.observe(hold)
    }
    while (this.tiles.length > n) {
      const t = this.tiles.pop()!
      this.near.unobserve(t.hold)
      if (t.c) t.c.width = t.c.height = 0
      t.hold.remove()
    }
  }
  /** Repaints what lies between two heights, once per frame. */
  dirty(y0 = -Infinity, y1 = Infinity) {
    for (const t of this.tiles) if (t.at < y1 && t.at + TILE > y0) t.stale = true
    this.raf ||= requestAnimationFrame(() => {
      this.raf = 0
      for (const t of this.tiles) if (t.stale && t.c) this.paintTile(t)
    })
  }
  dirtyItem = (a: Item) => this.dirty(a.ay + a.box[1], a.ay + a.box[3])
  private paintTile(t: Tile) {
    t.stale = false
    const c = t.c!
    const s = this.res()
    const w = Math.round(PAGE * s), h = Math.round(TILE * s)
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
    const g = c.getContext('2d')!
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, w, h)
    g.scale(s, s)
    for (const a of this.items) if (!this.hidden.has(a) && a.ay + a.box[3] > t.at && a.ay + a.box[1] < t.at + TILE) paint(g, a, -t.at)
  }
  /** Adds one stroke on top without repainting the rest. */
  stamp(a: Item) {
    for (const t of this.tiles)
      if (t.c && !t.stale && a.ay + a.box[3] > t.at && a.ay + a.box[1] < t.at + TILE) paint(t.c.getContext('2d')!, a, -t.at)
  }
  bottom = () => this.items.reduce((m, a) => Math.max(m, a.ay + a.box[3]), 0)
  recolour() {
    inkColour = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#000'
    grains.clear()
    this.dirty()
  }
  stop() {
    cancelAnimationFrame(this.raf)
    this.near.disconnect()
    this.height(0)
  }
}
